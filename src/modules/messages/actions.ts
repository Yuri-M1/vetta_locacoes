'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { dbError, uniqueViolation, validationError, type ActionResult } from '@/lib/actions'
import { whatsappStatus } from '@/lib/integrations/whatsapp'
import { dispatchSchema, messageTemplateSchema, textMessageSchema } from '@/schemas/messages'
import { processMessageQueue, type QueueResult } from './dispatcher'

const uuid = z.uuid()

function refresh() {
  revalidatePath('/mensagens', 'layout')
  revalidatePath('/motoristas', 'layout')
}

const NOT_CONFIGURED = 'A integração com o WhatsApp não está configurada. Programe o envio para depois ou configure o provedor.'

/** Envia agora o que acabou de entrar na fila; o restante fica para o agendador (a cada minuto). */
async function flush(dispatchId?: string): Promise<QueueResult | null> {
  try {
    return await processMessageQueue({ dispatchId, limit: 50 })
  } catch (e) {
    console.error('[mensagens] envio imediato', e)
    return null
  }
}

function sentMessage(r: QueueResult | null, total?: number): string {
  if (!r) return 'Mensagens na fila. O envio será concluído em instantes.'
  const rest = total !== undefined && total > r.claimed ? ` ${total - r.claimed} na fila para os próximos minutos.` : ''
  if (r.failed && !r.sent) return `O envio falhou (${r.failed}). Veja o motivo no histórico.${rest}`
  if (r.failed) return `${r.sent} enviada(s) e ${r.failed} com falha. Veja o histórico.${rest}`
  return `${r.sent} mensagem(ns) enviada(s).${rest}`
}

// ----------------------------------------------------------------------------- Modelos

export async function saveMessageTemplateAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  await requirePermission('messages.templates')
  if (id !== null && !uuid.safeParse(id).success) return { ok: false, error: 'Modelo inválido.' }
  const parsed = messageTemplateSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const row = { ...parsed.data, variables: parsed.data.variables }
  const { data, error } = id
    ? await supabase.from('message_templates').update(row).eq('id', id).select('id').single()
    : await supabase.from('message_templates').insert(row).select('id').single()
  if (error) {
    return (
      uniqueViolation(error, { message_templates_meta_name_language_key: ['meta_name', 'Já existe um modelo com este nome e idioma.'] }) ??
      dbError(error, 'Não foi possível salvar o modelo.')
    )
  }
  refresh()
  return { ok: true, message: 'Modelo salvo.', data: { id: data.id } }
}

export async function deleteMessageTemplateAction(id: string): Promise<ActionResult> {
  await requirePermission('messages.templates')
  if (!uuid.safeParse(id).success) return { ok: false, error: 'Modelo inválido.' }
  const supabase = await createClient()
  const { error } = await supabase.from('message_templates').delete().eq('id', id)
  if (error) {
    if (error.code === '23503') return { ok: false, error: 'Este modelo já foi usado em disparos: desative-o em vez de excluir.' }
    return dbError(error, 'Não foi possível excluir o modelo.')
  }
  refresh()
  return { ok: true, message: 'Modelo excluído.' }
}

// ----------------------------------------------------------------------------- Disparos

export async function createDispatchAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const profile = await requirePermission('messages.send')
  const parsed = dispatchSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  if ((v.audience !== 'motoristas' || v.driver_ids.length > 1) && !can(profile.role, 'messages.broadcast')) {
    return { ok: false, error: 'Envio para grupos ou para vários motoristas: somente administrador ou gerente.' }
  }
  if (v.sendNow && !whatsappStatus().configured) return { ok: false, error: NOT_CONFIGURED }

  const supabase = await createClient()
  const { data: id, error } = await supabase.rpc('message_dispatch_create', {
    p_title: v.title,
    p_template: v.template_id,
    p_values: v.values,
    p_audience: v.audience,
    p_drivers: v.driver_ids,
    p_recurrence: v.recurrence,
    p_starts_at: v.starts_at,
    p_until: v.until ?? undefined,
  })
  if (error) return dbError(error, 'Não foi possível criar o disparo.')

  if (v.sendNow) {
    const { count } = await supabase.from('messages').select('id', { count: 'exact', head: true }).eq('dispatch_id', id).eq('status', 'pendente')
    const result = await flush(id)
    refresh()
    return { ok: true, message: sentMessage(result, count ?? undefined), data: { id } }
  }
  refresh()
  const warn = whatsappStatus().configured ? '' : ' Atenção: o WhatsApp ainda não está configurado; nada será enviado até a configuração.'
  return { ok: true, message: `Envio programado.${warn}`, data: { id } }
}

export async function setDispatchStatusAction(id: string, status: 'ativa' | 'pausada' | 'cancelada'): Promise<ActionResult> {
  await requirePermission('messages.send')
  if (!uuid.safeParse(id).success || !['ativa', 'pausada', 'cancelada'].includes(status)) return { ok: false, error: 'Pedido inválido.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('message_dispatch_set_status', { p_id: id, p_status: status })
  if (error) return dbError(error, 'Não foi possível alterar o disparo.')
  refresh()
  return { ok: true, message: status === 'ativa' ? 'Disparo retomado.' : status === 'pausada' ? 'Disparo pausado.' : 'Disparo cancelado.' }
}

// ----------------------------------------------------------------------------- Conversa com um motorista

export async function sendTextMessageAction(driverId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('messages.send')
  if (!uuid.safeParse(driverId).success) return { ok: false, error: 'Motorista inválido.' }
  const parsed = textMessageSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  if (!whatsappStatus().configured) return { ok: false, error: 'A integração com o WhatsApp não está configurada.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('message_send_text', { p_driver: driverId, p_body: parsed.data.body })
  if (error) return dbError(error, 'Não foi possível enviar a mensagem.')
  const result = await flush()
  refresh()
  if (result && result.failed && !result.sent) return { ok: false, error: 'O WhatsApp recusou a mensagem. Veja o motivo na conversa.' }
  return { ok: true, message: 'Mensagem enviada.' }
}

export async function retryMessageAction(id: string): Promise<ActionResult> {
  await requirePermission('messages.send')
  if (!uuid.safeParse(id).success) return { ok: false, error: 'Mensagem inválida.' }
  if (!whatsappStatus().configured) return { ok: false, error: 'A integração com o WhatsApp não está configurada.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('message_retry', { p_id: id })
  if (error) return dbError(error, 'Não foi possível reenviar a mensagem.')
  const result = await flush()
  refresh()
  return { ok: true, message: sentMessage(result) }
}

export async function setDriverOptOutAction(driverId: string, optOut: boolean): Promise<ActionResult> {
  await requirePermission('messages.send')
  if (!uuid.safeParse(driverId).success || typeof optOut !== 'boolean') return { ok: false, error: 'Pedido inválido.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('driver_set_whatsapp_opt_out', { p_driver: driverId, p_opt_out: optOut })
  if (error) return dbError(error, 'Não foi possível alterar a preferência do motorista.')
  refresh()
  return { ok: true, message: optOut ? 'O motorista não receberá mais mensagens.' : 'O motorista voltará a receber mensagens.' }
}
