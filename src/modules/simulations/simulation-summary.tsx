import { StatCard } from '@/components/finance/stat-card'
import { formatBRL } from '@/lib/br/money'
import { cn } from '@/lib/utils'
import { formatPercent, paybackLabel } from './format'
import type { SimulationMetrics } from './types'

const signed = (v: number) => `${v > 0 ? '+' : ''}${formatBRL(v)}`

/** Indicadores principais: lucro mensal e anual (R$ e %), payback e comparação com a aplicação de referência. */
export function SimulationStats({ metrics, compact }: { metrics: SimulationMetrics; compact?: boolean }) {
  const m = metrics
  const profit = m.profit_month ?? 0
  const diff = m.benchmark_diff_month ?? 0
  const payback = paybackLabel(m.payback_months)
  return (
    <div className={cn('grid grid-cols-2 gap-3', compact ? 'lg:grid-cols-1' : 'lg:grid-cols-4')}>
      <StatCard label="Lucro mensal" value={formatBRL(profit)} tone={profit < 0 ? 'negative' : 'positive'}
        detail={`${formatPercent(m.roi_month_pct)} ao mês sobre a compra`} />
      <StatCard label="Lucro anual" value={formatBRL(m.profit_year)} tone={(m.profit_year ?? 0) < 0 ? 'negative' : 'positive'}
        detail={`${formatPercent(m.roi_year_pct)} ao ano sobre a compra`} />
      <StatCard label="Payback" value={payback.value} tone={m.payback_months ? 'signal' : 'negative'} detail={payback.detail} />
      <StatCard label="Diferença para a aplicação (mês)" value={signed(diff)}
        tone={diff < 0 ? 'negative' : 'positive'}
        detail={`A ${formatPercent(m.benchmark_rate)} a.m., a aplicação renderia ${formatBRL(m.benchmark_month)} por mês (${formatPercent(m.benchmark_year_pct)} ao ano).`} />
    </div>
  )
}

/** Demonstrativo mensal e anual: aluguel recebido − despesas = lucro. */
export function SimulationStatement({ metrics }: { metrics: SimulationMetrics }) {
  const m = metrics
  const cell = 'px-1.5 py-2 text-right font-mono tabular-nums whitespace-nowrap sm:px-2'
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs sm:text-sm">
        <caption className="sr-only">Demonstrativo da simulação</caption>
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-2 py-1.5 text-left font-medium"> </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">Por mês</th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">Por ano</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-border">
            <th scope="row" className="px-1.5 py-2 text-left sm:px-2 font-medium">
              Aluguel recebido
              <span className="block text-xs font-normal text-muted-foreground">
                {`${(m.rented_days_month ?? 0).toLocaleString('pt-BR')} de ${(m.days_month ?? 0).toLocaleString('pt-BR')} dias locados (${formatPercent(m.occupancy_pct)})`}
              </span>
            </th>
            <td className={cell}>{formatBRL(m.revenue_month)}</td>
            <td className={cell}>{formatBRL(m.revenue_year)}</td>
          </tr>
          {m.costs.map((c, i) => (
            <tr key={`${c.label}-${i}`} className="border-t border-border text-muted-foreground">
              <th scope="row" className="py-2 pr-1.5 pl-3 text-left font-normal sm:pl-4">
                {c.label}
                {c.frequency === 'percentual' && <span className="text-xs"> ({formatPercent(c.amount)} do aluguel)</span>}
              </th>
              <td className={cell}>{formatBRL(-c.monthly)}</td>
              <td className={cell}>{formatBRL(-c.annual)}</td>
            </tr>
          ))}
          <tr className="border-t border-border">
            <th scope="row" className="px-1.5 py-2 text-left sm:px-2 font-medium">Total de despesas</th>
            <td className={cell}>{formatBRL(-(m.costs_month ?? 0))}</td>
            <td className={cell}>{formatBRL(-(m.costs_year ?? 0))}</td>
          </tr>
          <tr className="border-t-2 border-border font-semibold">
            <th scope="row" className="px-1.5 py-2 text-left sm:px-2">Lucro</th>
            <td className={cn(cell, (m.profit_month ?? 0) < 0 ? 'text-negative' : 'text-positive')}>{formatBRL(m.profit_month)}</td>
            <td className={cn(cell, (m.profit_year ?? 0) < 0 ? 'text-negative' : 'text-positive')}>{formatBRL(m.profit_year)}</td>
          </tr>
          <tr className="text-xs text-muted-foreground">
            <th scope="row" className="px-2 py-1 text-left font-normal">Rentabilidade sobre a compra</th>
            <td className={cell}>{formatPercent(m.roi_month_pct)}</td>
            <td className={cell}>{formatPercent(m.roi_year_pct)}</td>
          </tr>
          <tr className="text-xs text-muted-foreground">
            <th scope="row" className="px-2 py-1 text-left font-normal">Margem sobre o aluguel</th>
            <td className={cell}>{formatPercent(m.margin_pct)}</td>
            <td className={cell}>{formatPercent(m.margin_pct)}</td>
          </tr>
          <tr className="border-t border-border text-xs text-muted-foreground">
            <th scope="row" className="px-1.5 py-2 text-left sm:px-2 font-normal">Aplicação de referência ({formatPercent(m.benchmark_rate)} a.m.)</th>
            <td className={cell}>{formatBRL(m.benchmark_month)}</td>
            <td className={cell}>{formatBRL(m.benchmark_year)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/** Referências para negociar: aluguel mínimo, aluguel que empata com a aplicação e compra × FIPE. */
export function SimulationThresholds({ metrics, weeklyRent }: { metrics: SimulationMetrics; weeklyRent: number }) {
  const m = metrics
  const fipe = m.fipe_diff_pct
  const items = [
    { label: 'Aluguel semanal que só cobre as despesas', value: m.min_weekly_rent == null ? '—' : formatBRL(m.min_weekly_rent) },
    {
      label: `Aluguel semanal para render o mesmo que a aplicação (${formatPercent(m.benchmark_rate)} a.m.)`,
      value: m.benchmark_weekly_rent == null ? '—' : formatBRL(m.benchmark_weekly_rent),
      note: m.benchmark_weekly_rent != null
        ? weeklyRent >= m.benchmark_weekly_rent ? 'O aluguel informado supera a aplicação.' : 'O aluguel informado rende menos que a aplicação.'
        : undefined,
    },
    {
      label: 'Valor de compra × FIPE',
      value: fipe == null ? '—' : fipe > 0 ? `${formatPercent(fipe)} abaixo` : fipe < 0 ? `${formatPercent(-fipe)} acima` : 'Igual à FIPE',
    },
  ]
  return (
    <dl className="grid gap-3 sm:grid-cols-3">
      {items.map((it) => (
        <div key={it.label} className="rounded-lg bg-secondary/40 p-3">
          <dt className="text-xs text-muted-foreground">{it.label}</dt>
          <dd className="mt-1 font-mono text-sm font-semibold tabular-nums">{it.value}</dd>
          {it.note && <dd className="mt-0.5 text-xs text-muted-foreground">{it.note}</dd>}
        </div>
      ))}
    </dl>
  )
}

export const SIMULATION_ASSUMPTIONS =
  'Mês médio de 30,42 dias (365 ÷ 12); o aluguel é proporcional aos dias locados. Despesas anuais entram por 1/12 ao mês. ' +
  'A aplicação de referência rende juros compostos sobre o valor de compra. Não considera a desvalorização do veículo, ' +
  'financiamento nem impostos sobre a receita.'
