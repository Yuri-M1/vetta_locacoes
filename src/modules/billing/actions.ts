'use server'

import { revalidatePath } from 'next/cache'
import { requireTenantMember } from '@/lib/auth/session'
import { validationError, type ActionResult } from '@/lib/actions'
import { AsaasError, getAsaasClient } from '@/lib/integrations/asaas'
import { createAdminClient } from '@/lib/supabase/admin'
import { asaasMobile, billingCustomerSchema } from '@/schemas/billing'
import { issueCharge } from './service'

const text = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '')
/** Situações em que a locadora precisa pagar já (não espera a antecedência do agendador). */
const MUST_PAY_NOW = new Set(['teste_expirado', 'atrasada', 'bloqueada'])

async function requireBillingAdmin() {
  const { subscription: s } = await requireTenantMember()
  if (!s.is_admin) return { error: 'Somente o administrador da locadora gerencia a assinatura.' } as const
  if (s.billing_exempt) return { error: 'Sua locadora é isenta de mensalidade.' } as const
  if (s.state === 'suspensa') return { error: 'Conta suspensa: fale com a equipe do Rodatrampo.' } as const
  return { subscription: s } as const
}

/** Ativa (ou atualiza) a cobrança automática: cadastra a locadora como cliente no Asaas. */
export async function activateAutoBillingAction(fd: FormData): Promise<ActionResult<{ invoiceUrl: string | null }>> {
  const guard = await requireBillingAdmin()
  if ('error' in guard) return { ok: false, error: guard.error as string }
  const s = guard.subscription
  const asaas = getAsaasClient()
  if (!asaas) return { ok: false, error: 'Pagamento online indisponível no momento. Fale com a equipe do Rodatrampo.' }

  const parsed = billingCustomerSchema.safeParse({
    name: text(fd.get('name')), document: text(fd.get('document')), email: text(fd.get('email')), mobile: text(fd.get('mobile')),
  })
  if (!parsed.success) return validationError(parsed.error)
  const d = parsed.data

  let customerId: string
  try {
    const customer = await asaas.upsertCustomer({
      name: d.name, cpfCnpj: d.document, email: d.email, mobilePhone: asaasMobile(d.mobile), externalReference: s.tenant_id,
    })
    customerId = customer.id
  } catch (e) {
    return { ok: false, error: e instanceof AsaasError && e.status === 400 ? e.message : 'Não foi possível cadastrar os dados de cobrança. Tente novamente.' }
  }
  const db = createAdminClient()
  const { error } = await db.rpc('platform_billing_set_customer', { p_tenant: s.tenant_id, p_customer: customerId })
  if (error) return { ok: false, error: 'Não foi possível ativar a cobrança automática. Tente novamente.' }

  const charge = await issueCharge(s.tenant_id, { force: MUST_PAY_NOW.has(s.state), asaas })
  revalidatePath('/assinatura')
  const invoiceUrl = charge.ok ? charge.charge?.invoice_url ?? null : null
  return {
    ok: true,
    data: { invoiceUrl },
    message: invoiceUrl ? 'Cobrança automática ativada. Sua fatura já está disponível.'
      : charge.ok ? 'Cobrança automática ativada. A fatura será enviada antes do vencimento.'
      : `Cobrança automática ativada, mas a fatura não pôde ser gerada agora: ${charge.error}`,
  }
}

/** Gera a fatura agora (ou devolve a que está em aberto). */
export async function payNowAction(): Promise<ActionResult<{ invoiceUrl: string | null }>> {
  const guard = await requireBillingAdmin()
  if ('error' in guard) return { ok: false, error: guard.error as string }
  const s = guard.subscription
  if (!s.auto_billing) return { ok: false, error: 'Ative a cobrança automática primeiro.' }
  const r = await issueCharge(s.tenant_id, { force: true })
  revalidatePath('/assinatura')
  if (!r.ok) return { ok: false, error: r.error }
  return { ok: true, data: { invoiceUrl: r.charge?.invoice_url ?? null }, message: 'Fatura gerada.' }
}
