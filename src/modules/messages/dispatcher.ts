import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { getWhatsappProvider, WhatsappError, type WhatsappProvider } from '@/lib/integrations/whatsapp'
import { resolveAsaasPix } from '@/modules/asaas/service'
import type { Json } from '@/types/database'

export type QueueResult = { configured: boolean; claimed: number; sent: number; failed: number }

const CONCURRENCY = 5

function asParams(value: Json): string[] {
  return Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v : v == null ? '' : String(v))) : []
}

function errorText(e: unknown): string {
  if (e instanceof WhatsappError) return e.detail ? `${e.message} (${e.detail})` : e.message
  console.error('[mensagens] falha inesperada no envio', e)
  return 'Falha inesperada no envio.'
}

/**
 * Envia as mensagens pendentes que já venceram (fila no banco, reservada com SKIP LOCKED).
 * Usa a chave de serviço porque roda também sem usuário (agendador do banco); quem chama é
 * responsável pela autorização (Server Action com permissão ou rota com segredo do agendador).
 * Sem provedor configurado não reserva nada: as mensagens continuam pendentes — nunca simula envio.
 */
export async function processMessageQueue(opts: { limit?: number; dispatchId?: string } = {}): Promise<QueueResult> {
  const provider = getWhatsappProvider()
  if (!provider) return { configured: false, claimed: 0, sent: 0, failed: 0 }

  const admin = createAdminClient()
  const { data, error } = await admin.rpc('messaging_claim', { p_limit: opts.limit ?? 50, p_dispatch: opts.dispatchId })
  if (error) {
    console.error('[mensagens] messaging_claim', error)
    throw new Error('Não foi possível ler a fila de mensagens.')
  }
  const queue: ((NonNullable<typeof data>)[number] & { failure?: string })[] = data ?? []
  const result: QueueResult = { configured: true, claimed: queue.length, sent: 0, failed: 0 }
  // Locadoras com o Asaas conectado: Pix da cobrança da parcela no lugar do Pix estático.
  await resolveAsaasPix(admin, queue as never)

  async function deliver(m: (typeof queue)[number]) {
    let providerId: string | null = null
    let failure: string | null = m.failure ?? null
    if (!failure) {
      try {
        providerId = (await send(provider!, m)).messageId
      } catch (e) {
        failure = errorText(e)
      }
    }
    // messaging_result aceita p_provider_id nulo (falha); o tipo gerado não expressa isso.
    const { error: saveError } = await admin.rpc('messaging_result', {
      p_id: m.id,
      p_provider_id: providerId as string,
      p_error: failure ?? undefined,
    })
    if (saveError) console.error('[mensagens] messaging_result', m.id, saveError)
    if (providerId) result.sent++
    else result.failed++
  }

  for (let i = 0; i < queue.length; i += CONCURRENCY) {
    await Promise.all(queue.slice(i, i + CONCURRENCY).map(deliver))
  }
  return result
}

function send(
  provider: WhatsappProvider,
  m: { phone: string; kind: string; template_name: string; language: string; params: Json; body: string; url_param: string | null },
) {
  if (!m.phone) throw new WhatsappError('O motorista não tem WhatsApp ou celular no cadastro.')
  if (m.kind === 'modelo') {
    return provider.sendTemplate({
      to: m.phone,
      name: m.template_name,
      language: m.language || 'pt_BR',
      params: asParams(m.params),
      urlButtonParam: m.url_param ?? undefined,
    })
  }
  return provider.sendText({ to: m.phone, body: m.body })
}
