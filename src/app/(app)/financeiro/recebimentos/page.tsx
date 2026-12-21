import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, Wallet } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { PeriodFilter } from '@/components/common/period-filter'
import { StatusBadge } from '@/components/common/status-badge'
import { receivableLabel } from '@/components/finance/receivable-list'
import { formatDate, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { PAYMENT_METHODS } from '@/lib/labels'
import { parsePeriod, periodLabel } from '@/lib/periods'
import { formatRentalNumber } from '@/lib/rentals'
import { firstParam } from '@/lib/search'
import { getFinanceSummary, listPayments, PAGE_SIZE } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Recebimentos' }

const FILTERS = [{ value: 'com_estornos', label: 'Incluir estornados' }]

export default async function PaymentsPage({ searchParams }: PageProps<'/financeiro/recebimentos'>) {
  await requirePermission('finance.view')
  const sp = await searchParams
  const q = firstParam(sp.q)
  const filter = firstParam(sp.situacao)
  const page = parsePage(sp.pagina)
  const period = parsePeriod({ periodo: firstParam(sp.periodo), de: firstParam(sp.de), ate: firstParam(sp.ate) }, todayISO())
  const [{ items, total }, summary] = await Promise.all([
    listPayments({ period, q, page, includeReversed: filter === 'com_estornos' }),
    getFinanceSummary(period),
  ])

  return (
    <>
      <PageHeader eyebrow="Financeiro" title="Recebimentos"
        description={`${periodLabel(period)} · ${formatBRL(summary.cash.received)} recebidos`} />
      <PeriodFilter period={period} className="mb-3" />
      <ListToolbar placeholder="Buscar por motorista, placa ou nº do recibo" filters={FILTERS} />
      {items.length === 0 ? (
        <EmptyState icon={Wallet} title="Nenhum recebimento no período" description="Os recebimentos são registrados na tela de cada parcela, em Contas a receber." />
      ) : (
        <>
          <ul className="grid gap-2">
            {items.map((p) => (
              <li key={p.id}>
                <Link href={`/financeiro/recebimentos/${p.id}`} className={`flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50 ${p.reversed_at ? 'opacity-70' : ''}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate font-semibold">{p.driver.full_name}</p>
                      <p className="shrink-0 font-mono font-semibold">{formatBRL(p.amount)}</p>
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                      <span>{formatDate(p.paid_on)} · {PAYMENT_METHODS[p.method]} · recibo nº <span className="font-mono">{p.receipt_number}</span></span>
                      <span>· {receivableLabel(p.receivable)} · <span className="font-mono">{formatRentalNumber(p.rental.number)}</span> · <span className="font-mono">{formatPlate(p.vehicle.plate)}</span></span>
                      {p.reversed_at && <StatusBadge label="Estornado" tone="negative" />}
                    </p>
                  </div>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/financeiro/recebimentos"
            params={{ q, situacao: filter, periodo: period.preset, de: period.preset === 'personalizado' ? period.from : undefined, ate: period.preset === 'personalizado' ? period.to : undefined }} />
        </>
      )}
    </>
  )
}
