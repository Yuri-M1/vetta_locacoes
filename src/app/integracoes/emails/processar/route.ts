import { safeEqual } from '@/lib/integrations/asaas'
import { emailCronSecret } from '@/modules/emails/config'
import { processPendingEmails } from '@/modules/emails/service'

// Processador dos e-mails automáticos, chamado pelo agendador do banco (pg_cron + pg_net) a cada hora
// quando há e-mails pendentes. Autenticado pelo cabeçalho x-vetta-cron (EMAIL_CRON_SECRET).
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const secret = emailCronSecret()
  if (!secret) return Response.json({ error: 'Processador não configurado.' }, { status: 503 })
  if (!safeEqual(request.headers.get('x-vetta-cron'), secret)) return Response.json({ error: 'Não autorizado.' }, { status: 401 })
  try {
    const result = await processPendingEmails(50)
    return Response.json(result, { status: result.configured ? 200 : 503 })
  } catch (e) {
    console.error('[e-mails] processar', e)
    return Response.json({ error: 'Falha ao processar os e-mails.' }, { status: 500 })
  }
}
