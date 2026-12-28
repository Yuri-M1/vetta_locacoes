import { createHash } from 'node:crypto'
import { safeEqual } from '@/lib/integrations/asaas'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseAsaasWebhook } from '@/modules/billing/webhook'

// Webhook do Asaas de UMA locadora (cadastrado na conta dela ao conectar a integração).
// Autenticado pelo cabeçalho asaas-access-token, conferido contra o SHA-256 guardado no banco.
// Pix recebido → recebimento na parcela (baixa automática), uma única vez por evento.
// Erro do banco → 500 (o Asaas reenvia); payload inválido → 400.
export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: Request, { params }: RouteContext<'/integracoes/asaas/locadoras/[tenant]'>) {
  const { tenant } = await params
  if (!UUID.test(tenant)) return Response.json({ error: 'Não encontrado.' }, { status: 404 })
  const token = request.headers.get('asaas-access-token')
  if (!token) return Response.json({ error: 'Não autorizado.' }, { status: 401 })

  const db = createAdminClient()
  const { data: creds, error: credError } = await db.rpc('asaas_tenant_credentials', { p_tenant: tenant })
  if (credError) {
    console.error('[asaas-locadora] webhook credenciais', credError.code, credError.message)
    return Response.json({ error: 'Falha ao conferir o webhook.' }, { status: 500 })
  }
  const expected = creds?.[0]?.webhook_token_hash
  const received = createHash('sha256').update(token).digest('hex')
  if (!expected || !safeEqual(received, expected)) return Response.json({ error: 'Não autorizado.' }, { status: 401 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'JSON inválido.' }, { status: 400 })
  }
  const event = parseAsaasWebhook(body)
  if (!event) return Response.json({ error: 'Evento inválido.' }, { status: 400 })
  if (!event.payment) return Response.json({ received: true, outcome: 'ignorado' })

  const { data, error } = await db.rpc('asaas_charge_webhook', {
    p_tenant: tenant, p_event_id: event.id, p_event: event.event, p_payment: event.payment as never,
  })
  if (error) {
    console.error('[asaas-locadora] webhook', event.event, error.code, error.message)
    return Response.json({ error: 'Falha ao processar o evento.' }, { status: 500 })
  }
  return Response.json({ received: true, outcome: data })
}
