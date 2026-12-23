import { StatCard } from '@/components/finance/stat-card'
import { formatBRL } from '@/lib/br/money'
import { cn } from '@/lib/utils'
import { formatPercent, paybackLabel, wealthMilestones, wealthNarrative } from './format'
import type { ProjectionPoint, SimulationMetrics } from './types'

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

/** Patrimônio no payback: locação (capital recuperado + veículo) × aplicação, com o texto explicativo. */
export function WealthComparison({ metrics, purchase, projection }: { metrics: SimulationMetrics; purchase: number; projection: ProjectionPoint[] }) {
  const m = metrics
  const diff = m.payback_wealth_diff
  const lines = wealthNarrative(m, purchase, (v) => formatBRL(v))
  const last = projection.at(-1)?.month ?? 0
  const byMonth = new Map(projection.map((p) => [p.month, p]))
  const milestones = wealthMilestones(last, m.payback_months, m.wealth_overtake_month).map((month) => byMonth.get(month)).filter((p) => p !== undefined)
  const cell = 'px-2 py-2 text-right font-mono tabular-nums whitespace-nowrap'
  return (
    <div className="grid gap-4">
      {m.payback_months && diff != null && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard label={`Locação no payback (mês ${m.payback_months})`} value={formatBRL(m.payback_rental_wealth)} tone="signal"
            detail={`${formatBRL(purchase)} de volta + veículo de ${formatBRL(m.payback_vehicle_value)}`} />
          <StatCard label={`Aplicação no mês ${m.payback_months}`} value={formatBRL(m.payback_benchmark_wealth)}
            detail={`${formatBRL(purchase)} a ${formatPercent(m.benchmark_rate)} ao mês, juros compostos`} />
          <StatCard label={diff >= 0 ? 'Vantagem da locação no payback' : 'Vantagem da aplicação no payback'} value={formatBRL(Math.abs(diff))}
            tone={diff >= 0 ? 'positive' : 'negative'}
            detail={`${formatPercent(purchase > 0 ? (Math.abs(diff) / purchase) * 100 : null)} do valor de compra`} />
        </div>
      )}
      <div className="grid gap-1.5 text-sm" data-testid="wealth-narrative">
        {lines.map((l) => <p key={l}>{l}</p>)}
      </div>
      {milestones.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-xs sm:text-sm">
            <caption className="sr-only">Patrimônio da locação e da aplicação ao longo do tempo</caption>
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-1.5 text-left font-medium">Mês</th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">Lucro acumulado</th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">Valor do veículo</th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">Locação</th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">Aplicação</th>
                <th scope="col" className="px-2 py-1.5 text-right font-medium">Diferença</th>
              </tr>
            </thead>
            <tbody>
              {milestones.map((p) => {
                const d = p.rental_wealth - p.benchmark_wealth
                const tags = [p.month === m.payback_months && 'payback', p.month === m.wealth_overtake_month && 'aplicação passa'].filter(Boolean)
                return (
                  <tr key={p.month} className={cn('border-t border-border', tags.length > 0 && 'bg-secondary/40')}>
                    <th scope="row" className="px-2 py-2 text-left font-medium whitespace-nowrap">
                      {p.month}
                      {tags.length > 0 && <span className="text-xs font-normal text-muted-foreground">{` (${tags.join(', ')})`}</span>}
                    </th>
                    <td className={cell}>{formatBRL(p.vehicle)}</td>
                    <td className={cn(cell, 'text-muted-foreground')}>{formatBRL(p.vehicle_value)}</td>
                    <td className={cell}>{formatBRL(p.rental_wealth)}</td>
                    <td className={cell}>{formatBRL(p.benchmark_wealth)}</td>
                    <td className={cn(cell, d < 0 ? 'text-negative' : 'text-positive')}>{signed(d)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="mt-1 text-xs text-muted-foreground">Diferença positiva: a locação (lucro acumulado + veículo) vale mais que a aplicação.</p>
        </div>
      )}
    </div>
  )
}

/** Resumo de uma linha para a prévia do formulário. */
export function WealthPreview({ metrics }: { metrics: SimulationMetrics }) {
  const m = metrics
  if (!m.payback_months || m.payback_wealth_diff == null) return null
  const diff = m.payback_wealth_diff
  return (
    <div className="rounded-lg bg-secondary/40 p-3 text-sm">
      <p className="text-xs text-muted-foreground">Patrimônio no payback (mês {m.payback_months})</p>
      <p className="mt-1">
        Locação <span className="font-mono font-semibold tabular-nums">{formatBRL(m.payback_rental_wealth)}</span>
        {' × '}aplicação <span className="font-mono font-semibold tabular-nums">{formatBRL(m.payback_benchmark_wealth)}</span>
      </p>
      <p className={cn('mt-0.5 text-xs font-medium', diff < 0 ? 'text-negative' : 'text-positive')}>
        {diff >= 0 ? 'Vantagem da locação' : 'Vantagem da aplicação'}: {formatBRL(Math.abs(diff))}
        {m.wealth_overtake_month ? ` · a aplicação passa no mês ${m.wealth_overtake_month}` : ''}
      </p>
    </div>
  )
}

export const SIMULATION_ASSUMPTIONS =
  'Mês médio de 30,42 dias (365 ÷ 12); o aluguel é proporcional aos dias locados. Despesas anuais entram por 1/12 ao mês. ' +
  'A aplicação de referência rende juros compostos sobre o valor de compra. No patrimônio da locação, o veículo perde valor pela ' +
  'desvalorização anual informada (composta) e o lucro do aluguel é somado sem render juros. Não considera financiamento, ' +
  'impostos sobre a receita nem custos de venda do veículo.'
