import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { AsaasError, getAsaasClient, type AsaasClient, type AsaasPayment } from '@/lib/integrations/asaas'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'

/**
 * Cobrança automática das mensalidades (Asaas). O valor e o vencimento vêm sempre do banco
 * (platform_billing_charge_prepare); aqui só se fala com o Asaas e se registra o resultado.
 * Usa a service role: chame só de rotas autenticadas por segredo ou depois de conferir o usuário.
 */

export type Charge = {
  id: string
  status: 'criando' | 'pendente' | 'vencida' | 'paga' | 'cancelada' | 'estornada' | 'erro'
  amount: number
  vehicles: number
  price_per_vehicle: number
  due_date: string
  billing_type: string | null
  invoice_url: string | null
  bank_slip_url: string | null
  paid_on: string | null
  external_id: string | null
  error: string | null
  created_at: string
}

type Prepared = Charge & { created: boolean; tenant_id: string; tenant_name: string; customer_id: string }

export type IssueResult = { ok: true; charge: Charge | null } | { ok: false; error: string }

export function chargeDescription(c: Pick<Prepared, 'tenant_name' | 'vehicles' | 'price_per_vehicle' | 'due_date'>): string {
  return `Rodatrampo — mensalidade de ${c.tenant_name}: ${c.vehicles} veículo(s) × ${formatBRL(c.price_per_vehicle)}. Vencimento ${formatDate(c.due_date)}.`
}

/**
 * Gera (ou devolve a que está em aberto) a cobrança da locadora.
 * Sem `force`, só gera dentro da antecedência configurada; retorna charge null fora dela.
 */
export async function issueCharge(tenantId: string, opts: { force?: boolean; asaas?: AsaasClient } = {}): Promise<IssueResult> {
  const asaas = opts.asaas ?? getAsaasClient()
  if (!asaas) return { ok: false, error: 'Cobrança pelo Asaas não configurada.' }
  const db = createAdminClient()
  const { data, error } = await db.rpc('platform_billing_charge_prepare', { p_tenant: tenantId, p_force: opts.force ?? false })
  if (error) return { ok: false, error: error.code === '22023' || error.code === 'P0002' ? error.message : 'Não foi possível preparar a cobrança.' }
  const prepared = data as Prepared | null
  if (!prepared) return { ok: true, charge: null }
  if (prepared.status !== 'criando') return { ok: true, charge: prepared }

  let payment: AsaasPayment
  try {
    // Retomada: uma tentativa anterior pode ter criado a cobrança sem receber a resposta.
    payment = (await asaas.findPaymentByReference(prepared.id)) ?? await asaas.createPayment({
      customer: prepared.customer_id,
      value: Number(prepared.amount),
      dueDate: prepared.due_date,
      description: chargeDescription(prepared),
      externalReference: prepared.id,
    })
  } catch (e) {
    const message = e instanceof AsaasError ? e.message : 'Falha ao gerar a cobrança no Asaas.'
    // Resultado incerto (timeout, 5xx): fica "criando" e a próxima execução confere antes de repetir.
    if (!(e instanceof AsaasError) || !e.uncertain) {
      await db.rpc('platform_billing_charge_failed', { p_charge: prepared.id, p_error: message })
    }
    console.error('[cobrança] Asaas', tenantId, message)
    return { ok: false, error: message }
  }

  const { error: saveError } = await db.rpc('platform_billing_charge_created', {
    p_charge: prepared.id, p_external_id: payment.id, p_invoice_url: payment.invoiceUrl ?? '',
    p_bank_slip_url: payment.bankSlipUrl ?? '', p_billing_type: payment.billingType ?? '',
  })
  if (saveError) {
    console.error('[cobrança] registrar', tenantId, saveError)
    return { ok: false, error: 'Cobrança gerada no Asaas, mas não foi possível registrá-la. Tente novamente.' }
  }
  return {
    ok: true,
    charge: { ...prepared, status: 'pendente', external_id: payment.id, invoice_url: payment.invoiceUrl ?? null, bank_slip_url: payment.bankSlipUrl ?? null },
  }
}

/** Execução do agendador: gera as cobranças das locadoras que vencem dentro da antecedência. */
export async function processDueCharges(limit = 50): Promise<{ configured: boolean; tenants: number; issued: number; failed: number }> {
  const asaas = getAsaasClient()
  if (!asaas) return { configured: false, tenants: 0, issued: 0, failed: 0 }
  const db = createAdminClient()
  const { data, error } = await db.rpc('platform_billing_due_tenants', { p_limit: limit })
  if (error) throw new Error('Não foi possível listar as locadoras a cobrar.')
  const ids = (data ?? []) as string[]
  let issued = 0
  let failed = 0
  for (const id of ids) {
    const r = await issueCharge(id, { asaas })
    if (r.ok && r.charge) issued++
    else if (!r.ok) failed++
  }
  return { configured: true, tenants: ids.length, issued, failed }
}

/**
 * Exclui no Asaas as cobranças em aberto da locadora (ex.: pagamento registrado à parte),
 * para o cliente não pagar duas vezes. Retorna quantas foram canceladas.
 */
export async function cancelOpenCharges(tenantId: string, opts: { onlyDueUntil?: string | null } = {}): Promise<number> {
  const asaas = getAsaasClient()
  const db = createAdminClient()
  const { data } = await db.from('tenant_charges').select('id, external_id, due_date, status')
    .eq('tenant_id', tenantId).in('status', ['criando', 'pendente', 'vencida', 'erro'])
  let cancelled = 0
  for (const c of data ?? []) {
    if (opts.onlyDueUntil && c.due_date > opts.onlyDueUntil) continue
    if (c.external_id) {
      if (!asaas) continue
      try {
        await asaas.deletePayment(c.external_id)
      } catch (e) {
        console.error('[cobrança] cancelar', c.id, e instanceof Error ? e.message : e)
        continue
      }
    }
    const { error } = await db.rpc('platform_billing_charge_cancelled', { p_charge: c.id })
    if (!error) cancelled++
  }
  return cancelled
}
