import 'server-only'
import { createClient } from '@/lib/supabase/server'

export type AsaasStatus = {
  connected: boolean
  environment: 'producao' | 'sandbox' | null
  accountName: string | null
  accountDocument: string | null
  keyHint: string | null
  pixKeyOk: boolean
  connectedAt: string | null
  lastEventAt: string | null
}

export async function getAsaasStatus(): Promise<AsaasStatus> {
  const supabase = await createClient()
  const { data } = await supabase.rpc('asaas_account_status')
  const r = data?.[0]
  return {
    connected: Boolean(r?.connected),
    environment: r?.environment === 'producao' || r?.environment === 'sandbox' ? r.environment : null,
    accountName: r?.account_name ?? null,
    accountDocument: r?.account_document ?? null,
    keyHint: r?.key_hint ?? null,
    pixKeyOk: Boolean(r?.pix_key_ok),
    connectedAt: r?.connected_at ?? null,
    lastEventAt: r?.last_event_at ?? null,
  }
}

export type ChargeStatus = 'pendente' | 'paga' | 'cancelada' | 'estornada'
export type RecentCharge = {
  id: string
  status: ChargeStatus
  value: number
  dueDate: string
  paidAt: string | null
  note: string | null
  cancelError: string | null
  driver: string | null
  installment: number | null
  createdAt: string
}

export async function listRecentCharges(limit = 20): Promise<RecentCharge[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('receivable_charges')
    .select('id, status, value, due_date, paid_at, note, cancel_error, created_at, driver:drivers(full_name), receivable:receivables(installment_number)')
    .order('created_at', { ascending: false })
    .limit(limit)
  return (data ?? []).map((c) => ({
    id: c.id,
    status: c.status as ChargeStatus,
    value: Number(c.value),
    dueDate: c.due_date,
    paidAt: c.paid_at,
    note: c.note,
    cancelError: c.cancel_error,
    driver: c.driver?.full_name ?? null,
    installment: c.receivable?.installment_number ?? null,
    createdAt: c.created_at,
  }))
}

/** Dados bancários e Pix da locadora (Configurações > Empresa), mostrados na tela da integração. */
export async function getBankData() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('company_settings')
    .select('bank_name, bank_code, bank_agency, bank_account, bank_account_type, bank_holder_name, bank_holder_document, pix_key_type, pix_key')
    .eq('id', 1)
    .maybeSingle()
  return data
}

/** Pix do Asaas gerado para a parcela (cobrança pendente), mostrado na tela da parcela. */
export type ReceivablePix = { value: number; dueDate: string; payload: string; invoiceUrl: string | null; expiresAt: string | null }

export async function getReceivablePix(receivableId: string): Promise<ReceivablePix | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('receivable_charges')
    .select('value, due_date, pix_payload, invoice_url, pix_expires_at')
    .eq('receivable_id', receivableId)
    .eq('status', 'pendente')
    .is('cancel_requested_at', null)
    .maybeSingle()
  if (!data?.pix_payload) return null
  return { value: Number(data.value), dueDate: data.due_date, payload: data.pix_payload, invoiceUrl: data.invoice_url, expiresAt: data.pix_expires_at }
}
