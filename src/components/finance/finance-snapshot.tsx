import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { AmountRow } from '@/components/finance/stat-card'
import { formatBRL } from '@/lib/br/money'
import type { FinanceSummary } from '@/modules/finance/queries'

const neg = (n: number) => formatBRL(n ? -n : 0)

/** Resumo financeiro (competência e caixa) de um veículo ou motorista, calculado no banco. */
export function FinanceSnapshot({ s, title, reportHref, scope }: { s: FinanceSummary; title: string; reportHref?: string; scope: 'vehicle' | 'driver' }) {
  const c = s.competence
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardContent>
        <h3 className="mb-2 text-sm font-semibold text-signal">{title} · competência</h3>
        <AmountRow label="Receita de locação" value={formatBRL(c.revenue)} />
        {scope === 'vehicle' && <AmountRow label="Manutenção" value={neg(c.maintenance)} />}
        {scope === 'vehicle' && <AmountRow label="Resultado operacional de locação" value={formatBRL(c.rental_result)} strong />}
        {scope === 'vehicle' && <AmountRow label="Outras despesas do veículo" value={neg(c.expenses)} />}
        {scope === 'vehicle' && <AmountRow label="Resultado do veículo" value={formatBRL(c.result)} strong />}
        {scope === 'driver' && <AmountRow label="Já vencido no período" value={formatBRL(s.receivables.due_to_date)} />}
        {scope === 'driver' && <AmountRow label="Inadimplência" value={`${String(s.receivables.default_rate).replace('.', ',')}%`} />}
      </CardContent></Card>
      <Card><CardContent>
        <h3 className="mb-2 text-sm font-semibold text-signal">Caixa e cobrança</h3>
        <AmountRow label="Recebido" value={formatBRL(s.cash.received)} />
        {scope === 'vehicle' && <AmountRow label="Manutenções pagas" value={neg(s.cash.maintenance_paid)} />}
        {scope === 'vehicle' && <AmountRow label="Despesas pagas" value={neg(s.cash.expenses_paid)} />}
        {scope === 'vehicle' && <AmountRow label="Resultado de caixa" value={formatBRL(s.cash.result)} strong />}
        <AmountRow label="Em aberto" value={formatBRL(s.receivables.open)} />
        <AmountRow label={`Vencido (${s.receivables.overdue_count})`} value={formatBRL(s.receivables.overdue)} />
        {(s.deposits.received > 0 || s.deposits.retained > 0) && (
          <AmountRow label="Cauções recebidas (fora do resultado)" value={formatBRL(s.deposits.received)} muted />
        )}
        {reportHref && <Link href={reportHref} className="mt-3 inline-block text-sm text-signal hover:underline">Abrir relatório detalhado</Link>}
      </CardContent></Card>
    </div>
  )
}
