import { safeEqual } from '@/lib/integrations/asaas'
import { billingCronSecret } from '@/modules/billing/config'
import { processDueCharges } from '@/modules/billing/service'

// Gerador das cobranças automáticas, chamado pelo agendador do banco (pg_cron + pg_net) quando há
// locadoras a cobrar. Autenticado pelo cabeçalho x-vetta-cron (BILLING_CRON_SECRET).
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const secret = billingCronSecret()
  if (!secret) return Response.json({ error: 'Gerador não configurado.' }, { status: 503 })
  if (!safeEqual(request.headers.get('x-vetta-cron'), secret)) return Response.json({ error: 'Não autorizado.' }, { status: 401 })
  try {
    const result = await processDueCharges(50)
    return Response.json(result, { status: result.configured ? 200 : 503 })
  } catch (e) {
    console.error('[cobrança] gerar', e)
    return Response.json({ error: 'Falha ao gerar as cobranças.' }, { status: 500 })
  }
}
