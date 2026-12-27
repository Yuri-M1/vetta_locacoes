import { asaasWebhookToken, safeEqual } from '@/lib/integrations/asaas'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseAsaasWebhook } from '@/modules/billing/webhook'
import { sendPendingEmailsSoon } from '@/modules/emails/service'

// Webhook de cobranças do Asaas. Autenticado pelo cabeçalho asaas-access-token (ASAAS_WEBHOOK_TOKEN).
// O banco processa cada evento uma única vez (o Asaas entrega "pelo menos uma vez").
// Erro do banco → 500, e o Asaas reenvia; payload inválido → 400.
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const token = asaasWebhookToken()
  if (!token) return Response.json({ error: 'Webhook não configurado.' }, { status: 503 })
  if (!safeEqual(request.headers.get('asaas-access-token'), token)) return Response.json({ error: 'Não autorizado.' }, { status: 401 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'JSON inválido.' }, { status: 400 })
  }
  const event = parseAsaasWebhook(body)
  if (!event) return Response.json({ error: 'Evento inválido.' }, { status: 400 })
  // Só eventos de cobrança interessam (assinaturas, transferências etc. são confirmados e ignorados).
  if (!event.payment) return Response.json({ received: true, outcome: 'ignorado' })

  const db = createAdminClient()
  const { data, error } = await db.rpc('platform_billing_webhook', {
    p_event_id: event.id, p_event: event.event, p_payment: event.payment as never,
  })
  if (error) {
    console.error('[asaas] webhook', event.event, error.code, error.message)
    return Response.json({ error: 'Falha ao processar o evento.' }, { status: 500 })
  }
  if (data === 'pago') sendPendingEmailsSoon() // comprovante de pagamento
  return Response.json({ received: true, outcome: data })
}
