import { timingSafeEqual } from 'node:crypto'
import { messagingCronSecret } from '@/lib/integrations/whatsapp'
import { processMessageQueue } from '@/modules/messages/dispatcher'

// Processador da fila de mensagens, chamado a cada minuto pelo agendador do banco (pg_cron + pg_net)
// quando há mensagens programadas vencidas. Autenticado pelo cabeçalho x-vetta-cron (MESSAGING_CRON_SECRET).
export const dynamic = 'force-dynamic'

function authorized(header: string | null, secret: string): boolean {
  if (!header) return false
  const a = Buffer.from(header)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(request: Request) {
  const secret = messagingCronSecret()
  if (!secret) return Response.json({ error: 'Processador não configurado.' }, { status: 503 })
  if (!authorized(request.headers.get('x-vetta-cron'), secret)) return Response.json({ error: 'Não autorizado.' }, { status: 401 })
  try {
    const result = await processMessageQueue({ limit: 100 })
    return Response.json(result, { status: result.configured ? 200 : 503 })
  } catch (e) {
    console.error('[mensagens] processar', e)
    return Response.json({ error: 'Falha ao processar a fila.' }, { status: 500 })
  }
}
