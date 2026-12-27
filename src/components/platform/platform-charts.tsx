'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import { ChartCard, INK, SERIES, TooltipBox, axisProps } from '@/components/dashboard/charts'
import { formatBRL, formatBRLCompact } from '@/lib/br/money'

const moneyAxis = { ...axisProps, width: 76, tickFormatter: (v: number) => formatBRLCompact(v) }
const bar = { maxBarSize: 28 }

function moneyTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload?.length) return null
  return <TooltipBox title={label} items={payload.map((p) => ({ label: String(p.name), value: formatBRL(Number(p.value)), color: p.color }))} />
}

/** Mensalidades recebidas por mês (caixa), últimos 12 meses. */
export function ReceivedChart({ data }: { data: { month: string; amount: number }[] }) {
  return (
    <ChartCard title="Mensalidades recebidas" description="Últimos 12 meses, pela data do pagamento."
      rows={data} columns={[{ key: 'month', label: 'Mês' }, { key: 'amount', label: 'Recebido', format: 'money' }]}>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={INK.grid} />
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...moneyAxis} />
          <Tooltip cursor={{ fill: INK.cursor, stroke: 'none' }} content={moneyTooltip} />
          <Bar dataKey="amount" name="Recebido" fill={SERIES.received} radius={[4, 4, 0, 0]} {...bar} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

/** Previsão: renovações das locadoras pagantes + fim dos testes (receita potencial). */
export function ForecastRevenueChart({ data }: { data: { month: string; renewals: number; trials: number }[] }) {
  return (
    <ChartCard title="Previsão de receita" description="Renovações que vencem no mês e testes que terminam no mês (potencial)."
      legend={[{ label: 'Renovações', color: SERIES.received }, { label: 'Fim do teste (potencial)', color: SERIES.revenue }]}
      rows={data} columns={[{ key: 'month', label: 'Mês' }, { key: 'renewals', label: 'Renovações', format: 'money' }, { key: 'trials', label: 'Testes (potencial)', format: 'money' }]}>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={INK.grid} />
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...moneyAxis} />
          <Tooltip cursor={{ fill: INK.cursor, stroke: 'none' }} content={moneyTooltip} />
          <Bar dataKey="renewals" name="Renovações" stackId="f" fill={SERIES.received} stroke={INK.surface} strokeWidth={2} {...bar} />
          <Bar dataKey="trials" name="Fim do teste (potencial)" stackId="f" fill={SERIES.revenue} stroke={INK.surface} strokeWidth={2} radius={[4, 4, 0, 0]} {...bar} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
