import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayISO } from '@/lib/br/date'
import { AsaasClient, AsaasError, asaasConfigFor, type AsaasEnvironment } from '@/lib/integrations/asaas'

/**
 * Recebimentos pelo Asaas da própria locadora (Pix por parcela + baixa automática pelo webhook).
 * Roda só no servidor com a service role: a chave de cada locadora vem do Vault por
 * asaas_tenant_credentials e nunca sai do servidor. O valor de cada cobrança é sempre o que o
 * banco calculou para a mensagem (multa e juros pela regra do sistema; nada calculado aqui).
 */

type Admin = ReturnType<typeof createAdminClient>
export type TenantAsaas = { client: AsaasClient; environment: AsaasEnvironment }

/** Eventos assinados no webhook da locadora. */
export const TENANT_WEBHOOK_EVENTS = [
  'PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'PAYMENT_DELETED', 'PAYMENT_REFUNDED', 'PAYMENT_PARTIALLY_REFUNDED',
  'PAYMENT_RECEIVED_IN_CASH_UNDONE', 'PAYMENT_CHARGEBACK_REQUESTED',
]

export function tenantWebhookPath(tenantId: string): string {
  return `/integracoes/asaas/locadoras/${tenantId}`
}

/** Cliente do Asaas da locadora, ou null se a integração estiver desligada (ou a locadora sem acesso). */
export async function tenantAsaas(admin: Admin, tenantId: string): Promise<TenantAsaas | null> {
  const { data, error } = await admin.rpc('asaas_tenant_credentials', { p_tenant: tenantId })
  if (error) {
    console.error('[asaas-locadora] credenciais', error.code, error.message)
    return null
  }
  const row = data?.[0]
  if (!row?.active || !row.api_key) return null
  const environment = row.environment === 'sandbox' ? 'sandbox' : 'producao'
  return { client: new AsaasClient(asaasConfigFor(row.api_key, environment)), environment }
}

/** Celular no formato do Asaas (DDD + número, sem +55); outros países ficam de fora. */
export function asaasMobile(phone: string | null | undefined): string | null {
  const m = /^\+55(\d{10,11})$/.exec(phone ?? '')
  return m ? m[1] : null
}

function errorText(e: unknown): string {
  if (e instanceof AsaasError) return e.message
  if (e instanceof Error) return e.message
  return 'Falha inesperada no Asaas.'
}

async function ensureCustomer(admin: Admin, tenantId: string, asaas: TenantAsaas, driverId: string): Promise<string> {
  const { data: known } = await admin.from('asaas_customers').select('external_id')
    .eq('tenant_id', tenantId).eq('driver_id', driverId).eq('environment', asaas.environment).maybeSingle()
  if (known) return known.external_id
  const { data: d, error } = await admin.from('drivers').select('id, full_name, cpf, email, mobile_phone, whatsapp')
    .eq('id', driverId).eq('tenant_id', tenantId).single()
  if (error || !d) throw new Error('Motorista da parcela não encontrado.')
  if (!d.cpf) throw new Error('O motorista não tem CPF cadastrado (o Asaas exige CPF para a cobrança).')
  const customer = (await asaas.client.findCustomerByDocument(d.cpf)) ?? (await asaas.client.createQuietCustomer({
    name: d.full_name, cpfCnpj: d.cpf, email: d.email, mobilePhone: asaasMobile(d.whatsapp ?? d.mobile_phone), externalReference: d.id,
  }))
  await admin.from('asaas_customers').upsert(
    { tenant_id: tenantId, driver_id: d.id, environment: asaas.environment, external_id: customer.id },
    { onConflict: 'tenant_id,driver_id,environment', ignoreDuplicates: true },
  )
  return customer.id
}

export type ChargeRequest = { receivableId: string; value: number; dueDate: string }
type ChargeRow = { id: string; environment: string; external_id: string | null; value: number; due_date: string; pix_payload: string | null; pix_expires_at: string | null }

const CHARGE_COLUMNS = 'id, environment, external_id, value, due_date, pix_payload, pix_expires_at'

async function pendingCharge(admin: Admin, tenantId: string, receivableId: string): Promise<ChargeRow | null> {
  const { data } = await admin.from('receivable_charges').select(CHARGE_COLUMNS)
    .eq('tenant_id', tenantId).eq('receivable_id', receivableId).eq('status', 'pendente').maybeSingle()
  return data ? { ...data, value: Number(data.value) } : null
}

async function refreshQrCode(admin: Admin, asaas: TenantAsaas, row: ChargeRow, externalId: string): Promise<string> {
  const qr = await asaas.client.pixQrCode(externalId)
  if (!qr.payload) throw new Error('O Asaas não devolveu o Pix copia e cola (confira se a conta tem chave Pix cadastrada).')
  const expires = qr.expirationDate ? new Date(qr.expirationDate.replace(' ', 'T') + (qr.expirationDate.length <= 19 ? '-03:00' : '')) : null
  await admin.from('receivable_charges')
    .update({ pix_payload: qr.payload, pix_expires_at: expires && !Number.isNaN(expires.getTime()) ? expires.toISOString() : null })
    .eq('id', row.id)
  return qr.payload
}

/**
 * Cobrança Pendente da parcela no Asaas com o valor e o vencimento pedidos (cria, reaproveita ou altera)
 * e o Pix copia e cola dela. Uma cobrança pendente por parcela (índice único no banco).
 */
export async function ensureReceivableCharge(admin: Admin, tenantId: string, asaas: TenantAsaas, req: ChargeRequest): Promise<{ id: string; payload: string }> {
  const value = Math.round(req.value * 100) / 100
  const today = todayISO()
  const dueDate = req.dueDate < today ? today : req.dueDate

  let row = await pendingCharge(admin, tenantId, req.receivableId)
  if (row && row.environment !== asaas.environment) {
    // Conta trocada (outro ambiente): a cobrança antiga fica para cancelar no painel do Asaas anterior.
    await admin.from('receivable_charges').update({ status: 'cancelada', note: 'Conta do Asaas trocada: cancele no painel da conta anterior, se ainda existir.' }).eq('id', row.id)
    row = null
  }

  if (!row) {
    const { data: rc, error } = await admin.from('receivables')
      .select('id, driver_id, installment_number, status, rental:rentals(number)')
      .eq('id', req.receivableId).eq('tenant_id', tenantId).single()
    if (error || !rc) throw new Error('Parcela não encontrada.')
    if (rc.status !== 'em_aberto' && rc.status !== 'parcialmente_pago') throw new Error('A parcela não está em aberto.')
    const customer = await ensureCustomer(admin, tenantId, asaas, rc.driver_id)
    const { data: created, error: insertError } = await admin.from('receivable_charges')
      .insert({ tenant_id: tenantId, receivable_id: rc.id, driver_id: rc.driver_id, environment: asaas.environment, value, due_date: dueDate })
      .select(CHARGE_COLUMNS).single()
    if (insertError?.code === '23505') {
      row = await pendingCharge(admin, tenantId, req.receivableId) // outro envio criou ao mesmo tempo
      if (!row) throw new Error('Não foi possível reservar a cobrança da parcela.')
    } else if (insertError || !created) {
      throw new Error('Não foi possível registrar a cobrança da parcela.')
    } else {
      row = { ...created, value: Number(created.value) }
      const number = rc.rental?.number ? `LOC-${String(rc.rental.number).padStart(6, '0')}` : 'locação'
      try {
        const payment = await asaas.client.createPixPayment({
          customer, value, dueDate, externalReference: row.id,
          description: `${number} · parcela nº ${rc.installment_number}`,
        })
        await admin.from('receivable_charges').update({ external_id: payment.id, invoice_url: payment.invoiceUrl ?? null }).eq('id', row.id)
        return { id: row.id, payload: await refreshQrCode(admin, asaas, row, payment.id) }
      } catch (e) {
        if (!(e instanceof AsaasError && e.uncertain)) {
          await admin.from('receivable_charges').update({ status: 'cancelada', note: `Não criada no Asaas: ${errorText(e)}`.slice(0, 500) }).eq('id', row.id)
        }
        throw e
      }
    }
  }

  // Cobrança já existente: recupera o id (criação incerta), ajusta valor/vencimento e o QR Code.
  let externalId = row.external_id
  if (!externalId) {
    const found = await asaas.client.findPaymentByReference(row.id)
    if (!found) {
      await admin.from('receivable_charges').update({ status: 'cancelada', note: 'Criação no Asaas não confirmada.' }).eq('id', row.id)
      return ensureReceivableCharge(admin, tenantId, asaas, req)
    }
    externalId = found.id
    await admin.from('receivable_charges').update({ external_id: found.id, invoice_url: found.invoiceUrl ?? null }).eq('id', row.id)
  }
  const changed = row.value !== value || row.due_date !== dueDate
  if (changed) {
    await asaas.client.updatePayment(externalId, { value, dueDate })
    await admin.from('receivable_charges').update({ value, due_date: dueDate, pix_payload: null }).eq('id', row.id)
  }
  const expired = row.pix_expires_at ? new Date(row.pix_expires_at).getTime() < Date.now() + 60 * 60 * 1000 : false
  if (!changed && row.pix_payload && !expired) return { id: row.id, payload: row.pix_payload }
  return { id: row.id, payload: await refreshQrCode(admin, asaas, row, externalId) }
}

export type QueueItem = { id: string; params: unknown; failure?: string }

/**
 * Antes do envio: troca o Pix estático das mensagens marcadas para o Asaas pelo Pix da cobrança.
 * Se o Asaas falhar, segue o Pix estático (sem baixa automática) e registra o motivo; sem Pix
 * estático, a mensagem falha com o motivo (nunca sai sem o código).
 */
export async function resolveAsaasPix(admin: Admin, queue: QueueItem[]): Promise<void> {
  if (!queue.length) return
  const { data: rows, error } = await admin.from('message_pix')
    .select('message_id, tenant_id, receivable_id, amount, charge_due, due_date')
    .in('message_id', queue.map((m) => m.id)).eq('provider', 'asaas').is('charge_id', null)
  if (error) {
    console.error('[asaas-locadora] message_pix', error.code, error.message)
    return
  }
  const clients = new Map<string, TenantAsaas | null>()
  for (const r of rows ?? []) {
    const item = queue.find((m) => m.id === r.message_id)
    if (!item) continue
    try {
      if (!clients.has(r.tenant_id)) clients.set(r.tenant_id, await tenantAsaas(admin, r.tenant_id))
      const asaas = clients.get(r.tenant_id)
      if (!asaas) throw new Error('A integração com o Asaas está desligada.')
      if (!r.receivable_id || !r.amount) throw new Error('Mensagem sem parcela ou valor para a cobrança.')
      const charge = await ensureReceivableCharge(admin, r.tenant_id, asaas, {
        receivableId: r.receivable_id, value: Number(r.amount), dueDate: r.charge_due ?? r.due_date ?? todayISO(),
      })
      const { data: params, error: resolveError } = await admin.rpc('messaging_pix_resolve', { p_message: r.message_id, p_charge: charge.id })
      if (resolveError) throw new Error('Não foi possível gravar o Pix do Asaas na mensagem.')
      item.params = params
    } catch (e) {
      const note = `Pix do Asaas indisponível: ${errorText(e)}`
      console.error('[asaas-locadora] pix da mensagem', r.message_id, errorText(e))
      const { data: hasStatic } = await admin.rpc('messaging_pix_fallback', { p_message: r.message_id, p_note: note })
      if (!hasStatic) item.failure = `${note} A locadora também não tem chave Pix própria cadastrada.`
    }
  }
}

/** Cancela no Asaas as cobranças cujas parcelas mudaram por outro meio (quitadas, canceladas, saldo alterado). */
export async function processChargeCancellations(admin: Admin, limit = 30): Promise<{ cancelled: number; failed: number }> {
  const { data: rows, error } = await admin.from('receivable_charges')
    .select('id, tenant_id, environment, external_id, cancel_attempts')
    .eq('status', 'pendente').not('cancel_requested_at', 'is', null).lt('cancel_attempts', 5)
    .order('cancel_requested_at').limit(limit)
  if (error) {
    console.error('[asaas-locadora] cancelamentos', error.code, error.message)
    return { cancelled: 0, failed: 0 }
  }
  const result = { cancelled: 0, failed: 0 }
  const clients = new Map<string, TenantAsaas | null>()
  for (const r of rows ?? []) {
    try {
      if (!clients.has(r.tenant_id)) clients.set(r.tenant_id, await tenantAsaas(admin, r.tenant_id))
      const asaas = clients.get(r.tenant_id)
      if (!asaas || asaas.environment !== r.environment) {
        await admin.from('receivable_charges')
          .update({ cancel_attempts: 5, cancel_error: 'Integração desligada ou trocada: cancele a cobrança no painel do Asaas.' }).eq('id', r.id)
        result.failed++
        continue
      }
      const externalId = r.external_id ?? (await asaas.client.findPaymentByReference(r.id))?.id ?? null
      if (externalId) {
        try {
          await asaas.client.deletePayment(externalId)
        } catch (e) {
          if (!(e instanceof AsaasError && e.status === 404)) throw e
        }
      }
      await admin.from('receivable_charges').update({ status: 'cancelada', cancel_error: null }).eq('id', r.id).eq('status', 'pendente')
      result.cancelled++
    } catch (e) {
      await admin.from('receivable_charges')
        .update({ cancel_attempts: r.cancel_attempts + 1, cancel_error: errorText(e).slice(0, 300) }).eq('id', r.id)
      result.failed++
    }
  }
  return result
}
