import type { Metadata } from 'next'
import { CalendarClock } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { formatDate, formatDateTime } from '@/lib/br/date'
import { MESSAGE_AUDIENCE, MESSAGE_DISPATCH_STATUS, MESSAGE_RECURRENCE } from '@/lib/labels'
import { firstParam } from '@/lib/search'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { StatusBadge } from '@/components/common/status-badge'
import { DispatchControls } from '@/modules/messages/message-controls'
import { listDispatches, MESSAGES_PAGE_SIZE } from '@/modules/messages/queries'

export const metadata: Metadata = { title: 'Mensagens programadas' }

const FILTERS = (Object.keys(MESSAGE_DISPATCH_STATUS) as (keyof typeof MESSAGE_DISPATCH_STATUS)[]).map((s) => ({
  value: s,
  label: MESSAGE_DISPATCH_STATUS[s].label,
}))

export default async function DispatchesPage({ searchParams }: PageProps<'/mensagens/programadas'>) {
  const profile = await requirePermission('messages.send')
  const sp = await searchParams
  const status = firstParam(sp.situacao)
  const page = parsePage(sp.pagina)
  const { rows, total } = await listDispatches({ status, page })
  const manager = can(profile.role, 'messages.broadcast')

  return (
    <>
      <PageHeader eyebrow="Mensagens" title="Programadas" description="Disparos únicos e recorrentes, com o resultado de cada envio." />
      <ListToolbar placeholder="" searchable={false} filters={FILTERS} />
      {rows.length === 0 ? (
        <EmptyState icon={CalendarClock} title="Nenhum disparo" description="Os envios programados e os já realizados aparecem aqui." />
      ) : (
        <>
          <ul className="grid gap-2">
            {rows.map((d) => {
              const s = MESSAGE_DISPATCH_STATUS[d.status]
              const delivered = (d.tally.entregue ?? 0) + (d.tally.lida ?? 0)
              return (
                <li key={d.id} className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold">{d.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {d.template?.label} · {d.audience === 'motoristas'
                          ? `${d.driver_ids.length} motorista(s) escolhido(s)`
                          : MESSAGE_AUDIENCE[d.audience]}
                      </p>
                    </div>
                    <StatusBadge label={s.label} tone={s.tone} />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
                    <div><dt className="text-muted-foreground">Repetição</dt><dd>{MESSAGE_RECURRENCE[d.recurrence]}{d.until_date ? ` até ${formatDate(d.until_date)}` : ''}</dd></div>
                    <div><dt className="text-muted-foreground">Próximo envio</dt><dd>{d.status === 'ativa' && d.next_run_at ? formatDateTime(d.next_run_at) : '—'}</dd></div>
                    <div><dt className="text-muted-foreground">Último envio</dt><dd>{d.last_run_at ? formatDateTime(d.last_run_at) : '—'}</dd></div>
                    <div>
                      <dt className="text-muted-foreground">Mensagens</dt>
                      <dd>{d.total ? `${d.total} · ${delivered} entregue(s)${d.tally.falhou ? ` · ${d.tally.falhou} falha(s)` : ''}` : '—'}</dd>
                    </div>
                  </dl>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">Criado em {formatDateTime(d.created_at)}{d.author ? ` por ${d.author.full_name}` : ''}</p>
                    {(manager || d.created_by === profile.id) && <DispatchControls id={d.id} status={d.status} />}
                  </div>
                </li>
              )
            })}
          </ul>
          <Pagination page={page} pageSize={MESSAGES_PAGE_SIZE} total={total} basePath="/mensagens/programadas" params={{ situacao: status }} />
        </>
      )}
    </>
  )
}
