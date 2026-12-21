import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, Plus, ReceiptText, Repeat } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { PeriodFilter } from '@/components/common/period-filter'
import { StatusBadge } from '@/components/common/status-badge'
import { UrlSelect } from '@/components/common/url-select'
import { formatDate, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { EXPENSE_CATEGORIES, PAYABLE_STATUS } from '@/lib/labels'
import { parsePeriod, periodLabel } from '@/lib/periods'
import { firstParam } from '@/lib/search'
import { EXPENSE_FILTERS, getVehicleOptions, listExpenses, PAGE_SIZE } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Despesas' }

export default async function ExpensesPage({ searchParams }: PageProps<'/financeiro/despesas'>) {
  await requirePermission('finance.view')
  const sp = await searchParams
  const q = firstParam(sp.q)
  const filter = firstParam(sp.situacao)
  const page = parsePage(sp.pagina)
  const today = todayISO()
  const period = parsePeriod({ periodo: firstParam(sp.periodo), de: firstParam(sp.de), ate: firstParam(sp.ate) }, today)
  // "A pagar" e "Vencidas" mostram todas as pendências, de qualquer mês.
  const usePeriod = filter !== 'pendentes' && filter !== 'vencidas'
  const vehicleParam = firstParam(sp.veiculo)
  const vehicleId = vehicleParam && /^[0-9a-f-]{36}$/i.test(vehicleParam) ? vehicleParam : undefined
  const [{ items, total }, vehicles] = await Promise.all([
    listExpenses({ filter, q, page, period: usePeriod ? period : null, vehicleId }),
    getVehicleOptions(),
  ])
  const newHref = `/financeiro/despesas/nova${vehicleId ? `?veiculo=${vehicleId}` : ''}`
  const sum = items.reduce((s, e) => s + Math.round(Number(e.amount) * 100), 0) / 100

  return (
    <>
      <PageHeader eyebrow="Financeiro" title="Despesas operacionais"
        description={`${usePeriod ? periodLabel(period) : 'Todas as pendências'} · ${total} ${total === 1 ? 'despesa' : 'despesas'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href="/financeiro/despesas/recorrentes"><Repeat /> Recorrentes</Link></Button>
            <Button asChild><Link href={newHref}><Plus /> Nova despesa</Link></Button>
          </div>
        } />
      <UrlSelect param="veiculo" label="Veículo" allLabel="Todos os veículos" className="mb-3"
        options={vehicles.map((v) => ({ value: v.id, label: `${formatPlate(v.plate)} · ${v.brand} ${v.model}` }))} />
      {usePeriod && <PeriodFilter period={period} className="mb-3" />}
      <ListToolbar placeholder="Buscar por descrição ou fornecedor" filters={[...EXPENSE_FILTERS]} />
      {items.length === 0 ? (
        <EmptyState icon={ReceiptText} title="Nenhuma despesa encontrada" description="Registre seguro, IPVA, licenciamento, rastreador e despesas administrativas."
          action={<Button asChild><Link href={newHref}><Plus /> Nova despesa</Link></Button>} />
      ) : (
        <>
          <ul className="grid gap-2">
            {items.map((e) => {
              const overdue = e.status === 'pendente' && e.due_date && e.due_date < today
              return (
                <li key={e.id}>
                  <Link href={`/financeiro/despesas/${e.id}`} className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate font-semibold">{e.description}</p>
                        <p className="shrink-0 font-mono font-semibold">{formatBRL(e.amount)}</p>
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                        <span>{EXPENSE_CATEGORIES[e.category]} · {formatDate(e.competence_date)}</span>
                        <span>· {e.vehicle ? <span className="font-mono">{formatPlate(e.vehicle.plate)}</span> : 'Operação geral'}</span>
                        {e.supplier && <span>· {e.supplier}</span>}
                        {e.recurrence_id && <span className="inline-flex items-center gap-1">· <Repeat className="size-3" aria-hidden /> Recorrente</span>}
                        {overdue
                          ? <StatusBadge label={`Vencida em ${formatDate(e.due_date)}`} tone="negative" />
                          : <StatusBadge {...PAYABLE_STATUS[e.status]} />}
                      </p>
                    </div>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 text-right text-sm text-muted-foreground">Soma desta página: <span className="font-mono text-foreground">{formatBRL(sum)}</span></p>
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/financeiro/despesas"
            params={{ q, situacao: filter, veiculo: vehicleId, periodo: usePeriod ? period.preset : undefined, de: usePeriod && period.preset === 'personalizado' ? period.from : undefined, ate: usePeriod && period.preset === 'personalizado' ? period.to : undefined }} />
        </>
      )}
    </>
  )
}
