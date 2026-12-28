import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { normalizeSearch } from '@/lib/search'
import type { Database } from '@/types/database'
import { getMetaTemplates, type MetaTemplate } from '@/lib/integrations/whatsapp'
import { asVariables, usesPixButton } from './variables'
import { metaStatusInfo, metaTemplateProblem } from './meta-check'

type Enums = Database['public']['Enums']
export type MessageStatus = Enums['message_status']
export type DispatchStatus = Enums['message_dispatch_status']

export const MESSAGES_PAGE_SIZE = 30

export type TemplateOption = {
  id: string
  label: string
  meta_name: string
  language: string
  category: string
  body: string
  variables: string[]
  active: boolean
  /** Por que o modelo ainda não pode ser enviado (Meta), quando foi possível conferir. */
  notice?: string
}

export type MetaTemplateState = { label: string; tone: ReturnType<typeof metaStatusInfo>['tone']; usable: boolean; detail: string | null }

/**
 * Situação de cada modelo na Meta (chave = id do modelo no sistema). null quando não dá para conferir:
 * WHATSAPP_BUSINESS_ACCOUNT_ID ausente ou Meta fora do ar.
 */
export async function getMetaTemplateStates(
  templates: Pick<TemplateOption, 'id' | 'meta_name' | 'language' | 'body' | 'variables'>[],
): Promise<Map<string, MetaTemplateState> | null> {
  const meta = getMetaTemplates()
  if (!meta || !templates.length) return null
  let remote: MetaTemplate[]
  try {
    remote = await meta.list()
  } catch (e) {
    console.error('[mensagens] modelos da Meta', e)
    return null
  }
  const states = new Map<string, MetaTemplateState>()
  for (const t of templates) {
    const found = remote.find((r) => r.name === t.meta_name && r.language === t.language) ?? null
    const problem = found ? metaTemplateProblem(t.body, found, usesPixButton(t.variables)) : null
    if (problem) {
      states.set(t.id, { label: 'Diferente da Meta', tone: 'negative', usable: false, detail: problem })
      continue
    }
    const st = metaStatusInfo(found?.status ?? null)
    states.set(t.id, { ...st, detail: found?.rejectedReason ? `Motivo: ${found.rejectedReason}` : null })
  }
  return states
}

export async function listMessageTemplates(opts: { activeOnly?: boolean } = {}): Promise<TemplateOption[]> {
  const supabase = await createClient()
  let query = supabase.from('message_templates').select('id, label, meta_name, language, category, body, variables, active').order('label')
  if (opts.activeOnly) query = query.eq('active', true)
  const { data } = await query
  return (data ?? []).map((t) => ({ ...t, variables: asVariables(t.variables) }))
}

export async function getMessageTemplate(id: string): Promise<TemplateOption | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('message_templates')
    .select('id, label, meta_name, language, category, body, variables, active')
    .eq('id', id)
    .maybeSingle()
  return data ? { ...data, variables: asVariables(data.variables) } : null
}

export type DriverOption = { id: string; name: string; status: Enums['driver_status']; hasPhone: boolean; optOut: boolean }

/** Motoristas que podem ser escolhidos como destinatários (frota pequena: lista completa, sem paginação). */
export async function listDriverOptions(): Promise<DriverOption[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('drivers')
    .select('id, full_name, status, whatsapp, mobile_phone, whatsapp_opt_out_at')
    .is('deleted_at', null)
    .neq('status', 'bloqueado')
    .order('full_name')
    .limit(2000)
  return (data ?? []).map((d) => ({
    id: d.id,
    name: d.full_name,
    status: d.status,
    hasPhone: Boolean(d.whatsapp || d.mobile_phone),
    optOut: Boolean(d.whatsapp_opt_out_at),
  }))
}

/** Disparos programados/recorrentes com o resumo das mensagens geradas. */
export async function listDispatches(opts: { status?: string; page: number }) {
  const supabase = await createClient()
  let query = supabase
    .from('message_dispatches')
    .select(
      `id, title, audience, driver_ids, recurrence, starts_at, until_date, next_run_at, last_run_at, runs_count, status, created_at, created_by,
       template:message_templates(label),
       author:profiles!message_dispatches_created_by_fkey(full_name),
       messages(status)`,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range((opts.page - 1) * MESSAGES_PAGE_SIZE, opts.page * MESSAGES_PAGE_SIZE - 1)
  if (opts.status === 'ativa' || opts.status === 'pausada' || opts.status === 'concluida' || opts.status === 'cancelada') {
    query = query.eq('status', opts.status)
  }
  const { data, count } = await query
  const rows = (data ?? []).map(({ messages, ...d }) => {
    const tally: Partial<Record<MessageStatus, number>> = {}
    for (const m of messages ?? []) tally[m.status] = (tally[m.status] ?? 0) + 1
    return { ...d, tally, total: messages?.length ?? 0 }
  })
  return { rows, total: count ?? 0 }
}

const MESSAGE_STATUSES: MessageStatus[] = ['pendente', 'enviando', 'enviada', 'entregue', 'lida', 'falhou', 'cancelada', 'recebida']

/** Histórico geral (enviadas e recebidas), com busca pelo nome do motorista. */
export async function listMessages(opts: { status?: string; q?: string; page: number }) {
  const supabase = await createClient()
  let driverIds: string[] | null = null
  if (opts.q?.trim()) {
    const { data: drivers } = await supabase.from('drivers').select('id').ilike('search_name', `%${normalizeSearch(opts.q)}%`).limit(200)
    driverIds = (drivers ?? []).map((d) => d.id)
    if (!driverIds.length) return { rows: [], total: 0 }
  }
  let query = supabase
    .from('messages')
    .select(
      `id, direction, kind, body, status, phone, scheduled_for, sent_at, delivered_at, read_at, failed_at, received_at, error, created_at,
       driver:drivers(id, full_name),
       dispatch:message_dispatches(id, title)`,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range((opts.page - 1) * MESSAGES_PAGE_SIZE, opts.page * MESSAGES_PAGE_SIZE - 1)
  if (opts.status && MESSAGE_STATUSES.includes(opts.status as MessageStatus)) query = query.eq('status', opts.status as MessageStatus)
  if (driverIds) query = query.in('driver_id', driverIds)
  const { data, count } = await query
  return { rows: data ?? [], total: count ?? 0 }
}

/** Conversa com um motorista (últimas 200 mensagens, da mais antiga para a mais recente) e situação da janela de 24 h. */
export async function getDriverConversation(driverId: string) {
  const supabase = await createClient()
  const [{ data: messages }, { data: windowOpen }, { data: driver }] = await Promise.all([
    supabase
      .from('messages')
      .select('id, direction, kind, body, status, scheduled_for, sent_at, delivered_at, read_at, failed_at, received_at, error, created_at, dispatch:message_dispatches(title)')
      .eq('driver_id', driverId)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.rpc('message_window_open', { p_driver: driverId }),
    supabase.from('drivers').select('whatsapp, mobile_phone, whatsapp_opt_out_at, status').eq('id', driverId).maybeSingle(),
  ])
  return {
    messages: (messages ?? []).reverse(),
    windowOpen: Boolean(windowOpen),
    optOutAt: driver?.whatsapp_opt_out_at ?? null,
    phone: driver?.whatsapp ?? driver?.mobile_phone ?? null,
    blocked: driver?.status === 'bloqueado',
  }
}

export type ConversationMessage = Awaited<ReturnType<typeof getDriverConversation>>['messages'][number]

// ----------------------------------------------------------------------------- Cobrança automática

export type OverdueAutomation = { template_id: string; hours_after: number; active: boolean; activated_at: string | null }

export async function getOverdueAutomation(): Promise<OverdueAutomation | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('message_automations')
    .select('template_id, hours_after, active, activated_at')
    .eq('kind', 'parcela_vencida')
    .maybeSingle()
  return data
}

/** Situação para a tela: a locadora tem Pix (chave própria ou Asaas) e quais são as regras de multa e juros. */
export async function getCollectionSettings() {
  const supabase = await createClient()
  const [{ data }, { data: asaas }] = await Promise.all([
    supabase.from('company_settings').select('pix_key, late_fee_percent, monthly_interest_percent, grace_days').eq('id', 1).maybeSingle(),
    supabase.rpc('asaas_account_status'),
  ])
  const asaasConnected = Boolean(asaas?.[0]?.connected)
  return {
    hasPix: Boolean(data?.pix_key) || asaasConnected,
    asaasConnected,
    lateFee: data ? Number(data.late_fee_percent) : null,
    interest: data ? Number(data.monthly_interest_percent) : null,
    graceDays: data?.grace_days ?? 0,
  }
}

export type AutomationMessage = {
  id: string
  status: MessageStatus
  created_at: string
  error: string | null
  driver: string | null
  installment: number | null
  due_date: string | null
}

export async function listAutomationMessages(limit = 15): Promise<AutomationMessage[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('messages')
    .select('id, status, created_at, error, driver:drivers(full_name), receivable:receivables(installment_number, due_date)')
    .eq('automation', 'parcela_vencida')
    .order('created_at', { ascending: false })
    .limit(limit)
  return (data ?? []).map((m) => ({
    id: m.id,
    status: m.status,
    created_at: m.created_at,
    error: m.error,
    driver: m.driver?.full_name ?? null,
    installment: m.receivable?.installment_number ?? null,
    due_date: m.receivable?.due_date ?? null,
  }))
}
