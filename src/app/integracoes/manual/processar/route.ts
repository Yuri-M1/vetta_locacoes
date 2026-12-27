import { safeEqual } from '@/lib/integrations/asaas'
import { billingCronSecret } from '@/modules/billing/config'
import { processTrialManuals } from '@/modules/tenants/trial-manual'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const secret = billingCronSecret()
  if (!secret) return Response.json({ error: 'Processador não configurado.' }, { status: 503 })
  if (!safeEqual(request.headers.get('x-vetta-cron'), secret)) return Response.json({ error: 'Não autorizado.' }, { status: 401 })
  try {
    const result = await processTrialManuals()
    return Response.json(result, { status: result.configured ? 200 : 503 })
  } catch {
    console.error('[manual] falha ao processar a fila')
    return Response.json({ error: 'Falha ao processar a fila.' }, { status: 500 })
  }
}
