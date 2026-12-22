import { createAdminClient } from '@/lib/supabase/admin'
import { whatsappWebhookConfig } from '@/lib/integrations/whatsapp'
import { parseWebhook, verifyMetaSignature } from '@/modules/messages/webhook'

// Webhook da WhatsApp Business Cloud API (Meta): status de entrega (enviada, entregue, lida, falhou) e
// mensagens recebidas dos motoristas. Rota pública, mas só aceita chamadas assinadas com o App Secret.
export const dynamic = 'force-dynamic'

const MAX_BODY = 1024 * 1024

/** Verificação da assinatura do webhook (feita uma vez pelo painel da Meta). */
export async function GET(request: Request) {
  const config = whatsappWebhookConfig()
  if (!config) return new Response('Webhook não configurado.', { status: 503 })
  const params = new URL(request.url).searchParams
  if (params.get('hub.mode') === 'subscribe' && params.get('hub.verify_token') === config.verifyToken) {
    return new Response(params.get('hub.challenge') ?? '', { status: 200, headers: { 'Content-Type': 'text/plain' } })
  }
  return new Response('Token de verificação inválido.', { status: 403 })
}

export async function POST(request: Request) {
  const config = whatsappWebhookConfig()
  if (!config) return new Response('Webhook não configurado.', { status: 503 })

  const raw = await request.text()
  if (raw.length > MAX_BODY) return new Response('Conteúdo muito grande.', { status: 413 })
  if (!verifyMetaSignature(raw, request.headers.get('x-hub-signature-256'), config.appSecret)) {
    return new Response('Assinatura inválida.', { status: 401 })
  }

  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return new Response('JSON inválido.', { status: 400 })
  }

  const events = parseWebhook(payload, process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || null)
  if (!events.statuses.length && !events.inbound.length) return new Response('ok')

  const admin = createAdminClient()
  let failed = false
  for (const s of events.statuses) {
    const { error } = await admin.rpc('messaging_webhook_status', {
      p_provider_id: s.providerId,
      p_status: s.status,
      p_at: s.at,
      p_error: s.error ?? undefined,
    })
    if (error) {
      failed = true
      console.error('[webhook whatsapp] status', error)
    }
  }
  for (const m of events.inbound) {
    const { error } = await admin.rpc('messaging_webhook_inbound', { p_from: m.from, p_provider_id: m.providerId, p_body: m.body, p_at: m.at })
    if (error) {
      failed = true
      console.error('[webhook whatsapp] entrada', error)
    }
  }
  // 500 faz a Meta reenviar; as funções do banco ignoram repetições (id da mensagem é único).
  return failed ? new Response('Erro ao registrar.', { status: 500 }) : new Response('ok')
}
