import type { Metadata } from 'next'
import Link from 'next/link'
import { requirePermission } from '@/lib/auth/session'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/layout/page-header'
import { PeriodFilter } from '@/components/common/period-filter'
import { AmountRow, StatCard } from '@/components/finance/stat-card'
import { ReceivableList } from '@/components/finance/receivable-list'
import { todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { parsePeriod, periodLabel } from '@/lib/periods'
import { firstParam } from '@/lib/search'
import { getFinanceSummary, listReceivables } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Financeiro' }

const neg = (n: number) => (n ? formatBRL(-n) : formatBRL(0))

export default async function FinancePage({ searchParams }: PageProps<'/financeiro'>) {
  await requirePermission('finance.view')
  const sp = await searchParams
  const today = todayISO()
  const period = parsePeriod({ periodo: firstParam(sp.periodo), de: firstParam(sp.de), ate: firstParam(sp.ate) }, today)
  const [s, overdue, upcoming] = await Promise.all([
    getFinanceSummary(period),
    listReceivables({ filter: 'vencidas', page: 1 }),
    listReceivables({ filter: 'a_vencer', page: 1 }),
  ])
  const c = s.competence

  return (
    <>
      <PageHeader eyebrow="Gestão" title="Financeiro" description={`Visão geral · ${periodLabel(period)}`} />
      <PeriodFilter period={period} className="mb-5" />

      <ul className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <li><StatCard label="Receita contratada" value={formatBRL(c.revenue)} detail="competência (vencimentos)" /></li>
        <li><StatCard label="Recebido" value={formatBRL(s.cash.received)} detail="caixa (pagamentos)" tone="positive" href="/financeiro/recebimentos" /></li>
        <li><StatCard label="A receber" value={formatBRL(s.receivables.open)} detail="parcelas do período em aberto" href="/financeiro/receber?situacao=abertas" /></li>
        <li>
          <StatCard label="Vencido" value={formatBRL(s.receivables.overdue)} tone={s.receivables.overdue ? 'negative' : 'default'}
            detail={`inadimplência ${String(s.receivables.default_rate).replace('.', ',')}%`} href="/financeiro/receber?situacao=vencidas" />
        </li>
      </ul>

      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <Card><CardContent>
          <h2 className="mb-2 text-sm font-semibold text-signal">Competência</h2>
          <AmountRow label="Aluguéis devidos" value={formatBRL(c.rent)} />
          {c.km_excess > 0 && <AmountRow label="Km excedente" value={formatBRL(c.km_excess)} />}
          {c.surcharges > 0 && <AmountRow label="Juros e multas" value={formatBRL(c.surcharges)} />}
          {c.discounts > 0 && <AmountRow label="Descontos concedidos" value={neg(c.discounts)} />}
          <AmountRow label="Manutenção" value={neg(c.maintenance)} />
          <AmountRow label="Resultado operacional de locação" value={formatBRL(c.rental_result)} strong />
          <AmountRow label="Outras despesas operacionais" value={neg(c.expenses)} />
          <AmountRow label="Resultado operacional geral" value={formatBRL(c.result)} strong />
        </CardContent></Card>
        <Card><CardContent>
          <h2 className="mb-2 text-sm font-semibold text-signal">Caixa</h2>
          <AmountRow label="Valores recebidos" value={formatBRL(s.cash.received)} />
          <AmountRow label="Manutenções pagas" value={neg(s.cash.maintenance_paid)} />
          <AmountRow label="Despesas pagas" value={neg(s.cash.expenses_paid)} />
          <AmountRow label="Resultado de caixa" value={formatBRL(s.cash.result)} strong />
          <h3 className="mt-4 mb-1 text-xs font-semibold text-muted-foreground uppercase">Cauções (fora do resultado)</h3>
          <AmountRow label="Recebidas" value={formatBRL(s.deposits.received)} muted />
          <AmountRow label="Retidas por desconto" value={formatBRL(s.deposits.retained)} muted />
          <AmountRow label="Devolvidas" value={formatBRL(s.deposits.refunded)} muted />
        </CardContent></Card>
      </div>

      <section className="mb-5">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">Parcelas vencidas</h2>
          {overdue.total > 0 && <Link href="/financeiro/receber?situacao=vencidas" className="text-sm text-signal hover:underline">Ver todas ({overdue.total})</Link>}
        </div>
        {overdue.items.length ? <ReceivableList items={overdue.items.slice(0, 8)} today={today} /> : <p className="text-sm text-muted-foreground">Nenhuma parcela vencida.</p>}
      </section>
      <section>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">A vencer nos próximos 7 dias</h2>
          {upcoming.total > 0 && <Link href="/financeiro/receber?situacao=a_vencer" className="text-sm text-signal hover:underline">Ver todas ({upcoming.total})</Link>}
        </div>
        {upcoming.items.length ? <ReceivableList items={upcoming.items.slice(0, 8)} today={today} /> : <p className="text-sm text-muted-foreground">Nenhuma parcela a vencer nos próximos 7 dias.</p>}
      </section>
    </>
  )
}
