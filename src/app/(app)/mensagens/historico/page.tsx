import type { Metadata } from 'next'
import Link from 'next/link'
import { MessageCircle } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { formatDateTime } from '@/lib/br/date'
import { formatPhone } from '@/lib/br/phone'
import { whatsappStatus } from '@/lib/integrations/whatsapp'
import { MESSAGE_STATUS } from '@/lib/labels'
import { firstParam } from '@/lib/search'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { StatusBadge } from '@/components/common/status-badge'
import { RetryMessageButton } from '@/modules/messages/message-controls'
import { listMessages, MESSAGES_PAGE_SIZE } from '@/modules/messages/queries'

export const metadata: Metadata = { title: 'Histórico de mensagens' }

const FILTERS = (['pendente', 'enviada', 'entregue', 'lida', 'falhou', 'cancelada', 'recebida'] as const).map((s) => ({
  value: s,
  label: MESSAGE_STATUS[s].label,
}))

export default async function MessageHistoryPage({ searchParams }: PageProps<'/mensagens/historico'>) {
  await requirePermission('messages.send')
  const sp = await searchParams
  const q = firstParam(sp.q)
  const status = firstParam(sp.situacao)
  const page = parsePage(sp.pagina)
  const { rows, total } = await listMessages({ q, status, page })
  const configured = whatsappStatus().configured

  return (
    <>
      <PageHeader eyebrow="Mensagens" title="Histórico" description="Mensagens enviadas e recebidas pelo WhatsApp da empresa." />
      <ListToolbar placeholder="Buscar pelo nome do motorista" filters={FILTERS} />
      {rows.length === 0 ? (
        <EmptyState icon={MessageCircle} title="Nenhuma mensagem" description="As mensagens enviadas e as respostas dos motoristas aparecem aqui." />
      ) : (
        <>
          <ul className="grid gap-2">
            {rows.map((m) => {
              const s = MESSAGE_STATUS[m.status]
              const inbound = m.direction === 'entrada'
              const at = inbound ? m.received_at : m.sent_at ?? m.failed_at ?? m.scheduled_for ?? m.created_at
              return (
                <li key={m.id} className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {m.driver ? <Link href={`/motoristas/${m.driver.id}?aba=mensagens`} className="hover:underline">{m.driver.full_name}</Link>
                          : <span>{m.phone ? formatPhone(m.phone) : 'Número desconhecido'}</span>}
                        <span className="ml-2 text-xs font-normal text-muted-foreground">{inbound ? 'recebida' : 'enviada'}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(at)}{m.dispatch ? ` · ${m.dispatch.title}` : ''}</p>
                    </div>
                    <StatusBadge label={s.label} tone={s.tone} />
                  </div>
                  <p className="mt-2 line-clamp-4 text-sm whitespace-pre-wrap">{m.body}</p>
                  {m.status === 'falhou' && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      {m.error && <p className="text-xs text-negative">{m.error}</p>}
                      {m.driver && <RetryMessageButton id={m.id} disabled={!configured} />}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <Pagination page={page} pageSize={MESSAGES_PAGE_SIZE} total={total} basePath="/mensagens/historico" params={{ q, situacao: status }} />
        </>
      )}
    </>
  )
}
