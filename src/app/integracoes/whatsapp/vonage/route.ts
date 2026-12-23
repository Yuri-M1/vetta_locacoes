import { vonageWebhookConfig } from '@/lib/integrations/whatsapp'
import { parseVonageWebhook, verifyVonageSignature } from '@/modules/messages/vonage-webhook'
import { recordWebhookEvents } from '@/modules/messages/webhook-store'

// Webhook da Messages API da Vonage (use este endereço como "Inbound URL" e "Status URL" da aplicação):
// status de entrega (enviada, entregue, lida, falhou) e mensagens recebidas dos motoristas.
// Rota pública, mas só aceita chamadas com JWT assinado pela "signature secret" da conta Vonage.
export const dynamic = 'force-dynamic'

const MAX_BODY = 1024 * 1024

export async function POST(request: Request) {
  const config = vonageWebhookConfig()
  if (!config) return new Response('Webhook não configurado.', { status: 503 })

  const raw = await request.text()
  if (raw.length > MAX_BODY) return new Response('Conteúdo muito grande.', { status: 413 })
  if (!verifyVonageSignature(raw, request.headers.get('authorization'), config.signatureSecret)) {
    return new Response('Assinatura inválida.', { status: 401 })
  }

  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return new Response('JSON inválido.', { status: 400 })
  }

  // Erro faz a Vonage reenviar; as funções do banco ignoram repetições (id da mensagem é único).
  const ok = await recordWebhookEvents(parseVonageWebhook(payload, config.number), 'vonage')
  return ok ? new Response(null, { status: 204 }) : new Response('Erro ao registrar.', { status: 500 })
}
