'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { dbError, uniqueViolation, validationError, type ActionResult } from '@/lib/actions'
import { getMetaTemplates, whatsappStatus, WhatsappError, type MetaTemplate } from '@/lib/integrations/whatsapp'
import { automationSchema, dispatchSchema, messageTemplateSchema, textMessageSchema } from '@/schemas/messages'
import { processMessageQueue, type QueueResult } from './dispatcher'
import { META_CATEGORY, metaStatusInfo, metaTemplateDifference, metaTemplateProblem, metaTemplateUnusable, templateExamples } from './meta-check'
import { asVariables, usesPixButton } from './variables'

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

  // Nome e idioma repetidos: avisa antes de tocar na Meta.
  let dup = supabase.from('message_templates').select('id').eq('meta_name', row.meta_name).eq('language', row.language)
  if (id) dup = dup.neq('id', id)
  const { data: same } = await dup.limit(1)
  if (same?.length) return { ok: false, error: 'Revise os campos destacados.', fieldErrors: { meta_name: ['Já existe um modelo com este nome e idioma.'] } }

  // Modelo ativo: confere com a Meta. Se não existe lá, envia para aprovação; se existe e o texto (ou o botão do
  // Pix) mudou, envia a alteração para nova análise da Meta.
  let note = ''
  const pixButton = usesPixButton(row.variables)
  const draft = {
    name: row.meta_name,
    language: row.language,
    category: META_CATEGORY[row.category],
    body: row.body,
    examples: templateExamples(row.variables),
    pixButton,
  }
  const meta = row.active ? getMetaTemplates() : null
  if (row.active && !meta) {
    note = ' Atenção: o sistema não conferiu o modelo na Meta (WHATSAPP_BUSINESS_ACCOUNT_ID não configurado). Confira nome, idioma e texto no WhatsApp Manager.'
  } else if (meta) {
    try {
      const found = await meta.find(row.meta_name, row.language)
      if (found) {
        const unusable = metaTemplateUnusable(found)
        if (unusable) return { ok: false, error: unusable, fieldErrors: { body: [unusable] } }
        if (metaTemplateDifference(row.body, pixButton, found)) {
          if (!['APPROVED', 'REJECTED', 'PAUSED'].includes(found.status)) {
            const msg = 'O modelo está em análise na Meta: aguarde o resultado para alterar o texto.'
            return { ok: false, error: msg, fieldErrors: { body: [msg] } }
          }
          await meta.update(found.id, draft)
          note = ' Alteração enviada para nova análise da Meta: o modelo volta a ser usado assim que aprovado (em geral, em minutos).'
        } else {
          const st = metaStatusInfo(found.status)
          if (!st.usable) note = ` Situação na Meta: ${st.label.toLowerCase()}${found.rejectedReason ? ` (${found.rejectedReason})` : ''}.`
        }
      } else {
        await meta.create(draft)
        note = ' Enviado para aprovação da Meta: poderá ser usado depois de aprovado (em geral, de minutos a algumas horas).'
      }
    } catch (e) {
      if (e instanceof WhatsappError) {
        console.error('[mensagens] modelo na Meta', e.detail ?? e.message)
        return { ok: false, error: e.message }
      }
      throw e
    }
  }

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
  return { ok: true, message: `Modelo salvo.${note}`, data: { id: data.id } }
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

type TemplateCheck = { usable: boolean; missing: boolean; message: string }

/**
 * Situação do modelo na Meta antes de disparar. null = não deu para conferir (WABA não configurada ou
 * Meta fora do ar): o envio segue e, se a Meta recusar, a falha fica registrada no histórico.
 */
async function checkTemplateOnMeta(supabase: Awaited<ReturnType<typeof createClient>>, templateId: string): Promise<TemplateCheck | null> {
  const meta = getMetaTemplates()
  if (!meta) return null
  const { data: t } = await supabase.from('message_templates').select('label, meta_name, language, body, variables').eq('id', templateId).maybeSingle()
  if (!t) return null
  let found: MetaTemplate | null
  try {
    found = await meta.find(t.meta_name, t.language)
  } catch (e) {
    console.error('[mensagens] conferência do modelo', e instanceof WhatsappError ? (e.detail ?? e.message) : e)
    return null
  }
  if (!found) {
    return {
      usable: false,
      missing: true,
      message: `O modelo “${t.label}” (${t.meta_name}, ${t.language}) não existe na conta do WhatsApp. Abra Mensagens > Modelos e salve o modelo para enviá-lo à aprovação da Meta.`,
    }
  }
  const problem = metaTemplateProblem(t.body, found, usesPixButton(asVariables(t.variables)))
  if (problem) return { usable: false, missing: true, message: `Modelo “${t.label}”: ${problem}` }
  const st = metaStatusInfo(found.status)
  return { usable: st.usable, missing: false, message: `O modelo “${t.label}” ainda não pode ser usado: ${st.label.toLowerCase()}.` }
}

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
  // Modelo inexistente ou diferente na Meta: bloqueia sempre. Aguardando aprovação: bloqueia só o envio imediato.
  const check = await checkTemplateOnMeta(supabase, v.template_id)
  if (check && !check.usable && (v.sendNow || check.missing)) return { ok: false, error: check.message }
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
  const metaWarn = check && !check.usable ? ` Atenção: ${check.message} Se não for aprovado até o envio, a mensagem falha.` : ''
  return { ok: true, message: `Envio programado.${warn}${metaWarn}`, data: { id } }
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

// ----------------------------------------------------------------------------- Cobrança automática

export async function saveOverdueAutomationAction(input: unknown): Promise<ActionResult> {
  await requirePermission('messages.broadcast')
  const parsed = automationSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  const supabase = await createClient()
  // Ligando: o modelo precisa existir na Meta e conferir com o sistema (aguardando aprovação só gera aviso).
  const check = v.active ? await checkTemplateOnMeta(supabase, v.template_id) : null
  if (check?.missing) return { ok: false, error: check.message }
  const { error } = await supabase.rpc('message_automation_save', {
    p_kind: 'parcela_vencida',
    p_template: v.template_id,
    p_hours: v.hours_after,
    p_active: v.active,
  })
  if (error) return dbError(error, 'Não foi possível salvar a cobrança automática.')
  refresh()
  if (!v.active) return { ok: true, message: 'Cobrança automática desligada.' }
  const warn = !whatsappStatus().configured
    ? ' Atenção: o WhatsApp ainda não está configurado; nada será enviado até a configuração.'
    : check && !check.usable
      ? ` Atenção: ${check.message}`
      : ''
  return { ok: true, message: `Cobrança automática ligada.${warn}` }
}
