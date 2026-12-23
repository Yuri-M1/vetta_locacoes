import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { WebhookEvents } from './webhook'

/**
 * Grava status de entrega e mensagens recebidas (qualquer provedor). As funções do banco ignoram
 * repetições (o id da mensagem no provedor é único). Devolve false se algo falhou, para o provedor reenviar.
 */
export async function recordWebhookEvents(events: WebhookEvents, source: string): Promise<boolean> {
  if (!events.statuses.length && !events.inbound.length) return true
  const admin = createAdminClient()
  let ok = true
  for (const s of events.statuses) {
    const { error } = await admin.rpc('messaging_webhook_status', {
      p_provider_id: s.providerId,
      p_status: s.status,
      p_at: s.at,
      p_error: s.error ?? undefined,
    })
    if (error) {
      ok = false
      console.error(`[webhook ${source}] status`, error)
    }
  }
  for (const m of events.inbound) {
    const { error } = await admin.rpc('messaging_webhook_inbound', { p_from: m.from, p_provider_id: m.providerId, p_body: m.body, p_at: m.at })
    if (error) {
      ok = false
      console.error(`[webhook ${source}] entrada`, error)
    }
  }
  return ok
}
