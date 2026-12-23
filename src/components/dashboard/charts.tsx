'use client'

import { useState, type ReactNode } from 'react'
import { BarChart3, Table2 } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps as RechartsTooltipProps,
} from 'recharts'
import { formatBRL, formatBRLCompact } from '@/lib/br/money'
import { cn } from '@/lib/utils'

/*
 * Paleta dos gráficos (validada para o tema escuro sobre o painel #101f31):
 * cada série tem sempre a mesma cor em todos os gráficos. Azul (recebido) e violeta
 * (despesas operacionais) nunca aparecem juntos no mesmo gráfico.
 */
export const SERIES = {
  revenue: '#c0904c',     // Receita contratada (competência) — dourado da marca
  received: '#338ced',    // Recebido (caixa)
  maintenance: '#e24d8b', // Manutenção
  expenses: '#9887ef',    // Despesas operacionais
  defaultRate: '#e76624', // Inadimplência
  positive: '#338ced',    // Resultado positivo
  negative: '#eb6263',    // Resultado negativo
} as const
export const INK = { muted: '#8b9bb0', grid: '#1f3550', surface: '#101f31', cursor: 'rgba(244, 246, 248, 0.06)' }

const pct = (v: number | null | undefined) => (v == null ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`)

export type Column<Row> = { key: keyof Row & string; label: string; format?: 'money' | 'percent' | 'text' }
type LegendItem = { label: string; color: string }

/** Moldura dos gráficos: título, legenda, alternância gráfico/tabela (acessibilidade). */
export function ChartCard<Row extends Record<string, unknown>>({ title, description, legend, rows, columns, empty, children, className }: {
  title: string
  description?: string
  legend?: LegendItem[]
  rows: Row[]
  columns: Column<Row>[]
  empty?: string
  children: ReactNode
  className?: string
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const hasData = rows.length > 0
  return (
    <section className={cn('flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10', className)} aria-label={title}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {hasData && (
          <button
            type="button"
            onClick={() => setView(view === 'chart' ? 'table' : 'chart')}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label={view === 'chart' ? `Ver tabela: ${title}` : `Ver gráfico: ${title}`}
          >
            {view === 'chart' ? <Table2 className="size-4" aria-hidden /> : <BarChart3 className="size-4" aria-hidden />}
            {view === 'chart' ? 'Tabela' : 'Gráfico'}
          </button>
        )}
      </header>
      {!hasData ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{empty ?? 'Sem dados no período.'}</p>
      ) : view === 'table' ? (
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-xs">
            <caption className="sr-only">{title}</caption>
            <thead className="sticky top-0 bg-card text-muted-foreground">
              <tr>
                {columns.map((c, i) => (
                  <th key={c.key} scope="col" className={cn('px-2 py-1.5 font-medium', i === 0 ? 'text-left' : 'text-right')}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-t border-border">
                  {columns.map((c, i) => {
                    const v = r[c.key]
                    const text = c.format === 'money' ? formatBRL(v as number) : c.format === 'percent' ? pct(v as number | null) : String(v ?? '—')
                    return i === 0
                      ? <th key={c.key} scope="row" className="px-2 py-1.5 text-left font-normal">{text}</th>
                      : <td key={c.key} className="px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{text}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {legend && legend.length > 1 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {legend.map((l) => (
                <li key={l.label} className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm" style={{ background: l.color }} aria-hidden />
                  {l.label}
                </li>
              ))}
            </ul>
          )}
          <div aria-hidden>{children}</div>
        </>
      )}
    </section>
  )
}

/** Tooltip escuro: valores em tinta de texto, cor só na amostra da série. */
export function TooltipBox({ title, items }: { title?: ReactNode; items: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-40 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      {title && <p className="mb-1.5 font-medium">{title}</p>}
      <ul className="grid gap-1">
        {items.map((it) => (
          <li key={it.label} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              {it.color && <span className="size-2.5 rounded-sm" style={{ background: it.color }} aria-hidden />}
              {it.label}
            </span>
            <span className="font-mono tabular-nums">{it.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function seriesTooltip(format: (v: number) => string) {
  function Content({ active, payload, label }: RechartsTooltipProps) {
    if (!active || !payload?.length) return null
    return (
      <TooltipBox
        title={label}
        items={payload.map((p) => ({ label: String(p.name), value: p.value == null ? '—' : format(Number(p.value)), color: p.color }))}
      />
    )
  }
  return Content
}

export const axisProps = { tick: { fill: INK.muted, fontSize: 11 }, tickLine: false, axisLine: false } as const
const moneyAxis = { ...axisProps, width: 76, tickFormatter: (v: number) => formatBRLCompact(v) }
const grid = <CartesianGrid vertical={false} stroke={INK.grid} strokeWidth={1} />
const bar = { maxBarSize: 24, radius: [4, 4, 0, 0] as [number, number, number, number] }

export type MonthRow = {
  month: string
  rent: number
  received: number
  maintenance: number
  expenses: number
  defaultRate: number | null
  [key: string]: unknown
}

/** Evolução mensal das receitas: contratada (competência) × recebida (caixa). */
export function RevenueChart({ data, description }: { data: MonthRow[]; description?: string }) {
  return (
    <ChartCard
      title="Evolução mensal das receitas"
      description={description}
      legend={[{ label: 'Contratada (competência)', color: SERIES.revenue }, { label: 'Recebida (caixa)', color: SERIES.received }]}
      rows={data}
      columns={[{ key: 'month', label: 'Mês' }, { key: 'rent', label: 'Contratada', format: 'money' }, { key: 'received', label: 'Recebida', format: 'money' }]}
    >
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} barGap={2} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          {grid}
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...moneyAxis} />
          <Tooltip cursor={{ fill: INK.cursor, stroke: "none" }} content={seriesTooltip(formatBRL)} />
          <Bar dataKey="rent" name="Contratada" fill={SERIES.revenue} {...bar} />
          <Bar dataKey="received" name="Recebida" fill={SERIES.received} {...bar} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

/** Evolução mensal das despesas: manutenção + despesas operacionais (empilhadas). */
export function ExpensesChart({ data, description, operationalNote }: { data: MonthRow[]; description?: string; operationalNote?: string }) {
  const rows = data.map((d) => ({ ...d, total: d.maintenance + d.expenses }))
  return (
    <ChartCard
      title="Evolução mensal das despesas"
      description={operationalNote ?? description}
      legend={[{ label: 'Manutenção', color: SERIES.maintenance }, { label: 'Despesas operacionais', color: SERIES.expenses }]}
      rows={rows}
      columns={[
        { key: 'month', label: 'Mês' },
        { key: 'maintenance', label: 'Manutenção', format: 'money' },
        { key: 'expenses', label: 'Operacionais', format: 'money' },
        { key: 'total', label: 'Total', format: 'money' },
      ]}
    >
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          {grid}
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...moneyAxis} />
          <Tooltip cursor={{ fill: INK.cursor, stroke: "none" }} content={seriesTooltip(formatBRL)} />
          {/* Contorno da cor do painel = 2px de respiro entre os segmentos empilhados. */}
          <Bar dataKey="maintenance" name="Manutenção" stackId="d" fill={SERIES.maintenance} stroke={INK.surface} strokeWidth={2} maxBarSize={24} />
          <Bar dataKey="expenses" name="Operacionais" stackId="d" fill={SERIES.expenses} stroke={INK.surface} strokeWidth={2} maxBarSize={24} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

/** Comparativo receita × manutenção (linhas no mesmo eixo, em R$). */
export function RevenueVsMaintenanceChart({ data, description }: { data: MonthRow[]; description?: string }) {
  return (
    <ChartCard
      title="Receita × manutenção"
      description={description}
      legend={[{ label: 'Receita contratada', color: SERIES.revenue }, { label: 'Manutenção', color: SERIES.maintenance }]}
      rows={data}
      columns={[{ key: 'month', label: 'Mês' }, { key: 'rent', label: 'Receita', format: 'money' }, { key: 'maintenance', label: 'Manutenção', format: 'money' }]}
    >
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          {grid}
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...moneyAxis} />
          <Tooltip cursor={{ stroke: INK.muted, strokeWidth: 1 }} content={seriesTooltip(formatBRL)} />
          <Line type="linear" dataKey="rent" name="Receita" stroke={SERIES.revenue} strokeWidth={2}
            dot={{ r: 4, fill: SERIES.revenue, stroke: INK.surface, strokeWidth: 2 }} activeDot={{ r: 5, stroke: INK.surface, strokeWidth: 2 }} />
          <Line type="linear" dataKey="maintenance" name="Manutenção" stroke={SERIES.maintenance} strokeWidth={2}
            dot={{ r: 4, fill: SERIES.maintenance, stroke: INK.surface, strokeWidth: 2 }} activeDot={{ r: 5, stroke: INK.surface, strokeWidth: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

/** Evolução da inadimplência (% em atraso das parcelas vencidas em cada mês). */
export function DefaultRateChart({ data, description }: { data: MonthRow[]; description?: string }) {
  const hasRate = data.some((d) => d.defaultRate != null)
  return (
    <ChartCard
      title="Evolução da inadimplência"
      description={description}
      rows={hasRate ? data : []}
      empty="Nenhuma parcela vencida nesses meses."
      columns={[{ key: 'month', label: 'Mês' }, { key: 'defaultRate', label: 'Inadimplência', format: 'percent' }]}
    >
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          {grid}
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...axisProps} width={44} domain={[0, (max: number) => Math.max(10, Math.ceil(max / 10) * 10)]} tickFormatter={(v: number) => `${v}%`} />
          <Tooltip cursor={{ stroke: INK.muted, strokeWidth: 1 }} content={seriesTooltip((v) => pct(v))} />
          <Line type="linear" dataKey="defaultRate" name="Inadimplência" stroke={SERIES.defaultRate} strokeWidth={2} connectNulls={false}
            dot={{ r: 4, fill: SERIES.defaultRate, stroke: INK.surface, strokeWidth: 2 }} activeDot={{ r: 5, stroke: INK.surface, strokeWidth: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export type VehicleRow = { label: string; plate: string; result: number; revenue: number; maintenance: number; margin: number | null; [key: string]: unknown }

/** Rentabilidade por veículo: resultado operacional (competência), barras horizontais divergentes. */
export function VehicleProfitChart({ data, description }: { data: VehicleRow[]; description?: string }) {
  const height = Math.max(120, data.length * 32 + 24)
  function Content({ active, payload }: RechartsTooltipProps) {
    const row = payload?.[0]?.payload as VehicleRow | undefined
    if (!active || !row) return null
    return (
      <TooltipBox
        title={`${row.plate} · ${row.label}`}
        items={[
          { label: 'Receita', value: formatBRL(row.revenue) },
          { label: 'Manutenção', value: formatBRL(row.maintenance) },
          { label: 'Resultado', value: formatBRL(row.result), color: row.result < 0 ? SERIES.negative : SERIES.positive },
          { label: 'Margem', value: pct(row.margin) },
        ]}
      />
    )
  }
  return (
    <ChartCard
      title="Rentabilidade por veículo"
      description={description}
      legend={[{ label: 'Resultado positivo', color: SERIES.positive }, { label: 'Resultado negativo', color: SERIES.negative }]}
      rows={data}
      empty="Nenhum veículo com movimento no período."
      columns={[
        { key: 'plate', label: 'Placa' },
        { key: 'revenue', label: 'Receita', format: 'money' },
        { key: 'maintenance', label: 'Manutenção', format: 'money' },
        { key: 'result', label: 'Resultado', format: 'money' },
        { key: 'margin', label: 'Margem', format: 'percent' },
      ]}
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid horizontal={false} stroke={INK.grid} strokeWidth={1} />
          <XAxis type="number" {...axisProps} tickFormatter={(v: number) => formatBRLCompact(v)} />
          <YAxis type="category" dataKey="plate" {...axisProps} width={72} />
          <Tooltip cursor={{ fill: INK.cursor, stroke: "none" }} content={Content} />
          <Bar dataKey="result" name="Resultado" maxBarSize={20} radius={[0, 4, 4, 0]}>
            {data.map((d) => <Cell key={d.plate} fill={d.result < 0 ? SERIES.negative : SERIES.positive} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export type SliceRow = { label: string; group: 'manutencao' | 'operacional'; total: number; share: number; [key: string]: unknown }

/** Distribuição das despesas por categoria (barras horizontais, cor pelo grupo). */
export function ExpenseDistributionChart({ data, description }: { data: SliceRow[]; description?: string }) {
  const height = Math.max(120, data.length * 30 + 24)
  const groups = new Set(data.map((d) => d.group))
  function Content({ active, payload }: RechartsTooltipProps) {
    const row = payload?.[0]?.payload as SliceRow | undefined
    if (!active || !row) return null
    return (
      <TooltipBox
        title={row.label}
        items={[
          { label: row.group === 'manutencao' ? 'Manutenção' : 'Despesa operacional', value: formatBRL(row.total), color: row.group === 'manutencao' ? SERIES.maintenance : SERIES.expenses },
          { label: 'Participação', value: pct(row.share) },
        ]}
      />
    )
  }
  return (
    <ChartCard
      title="Distribuição das despesas por categoria"
      description={description}
      legend={[
        ...(groups.has('manutencao') ? [{ label: 'Manutenção', color: SERIES.maintenance }] : []),
        ...(groups.has('operacional') ? [{ label: 'Despesas operacionais', color: SERIES.expenses }] : []),
      ]}
      rows={data}
      empty="Nenhuma despesa no período."
      columns={[{ key: 'label', label: 'Categoria' }, { key: 'total', label: 'Valor', format: 'money' }, { key: 'share', label: 'Participação', format: 'percent' }]}
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid horizontal={false} stroke={INK.grid} strokeWidth={1} />
          <XAxis type="number" {...axisProps} tickFormatter={(v: number) => formatBRLCompact(v)} />
          <YAxis type="category" dataKey="label" {...axisProps} width={112} tickFormatter={(v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v)} />
          <Tooltip cursor={{ fill: INK.cursor, stroke: "none" }} content={Content} />
          <Bar dataKey="total" name="Valor" maxBarSize={20} radius={[0, 4, 4, 0]}>
            {data.map((d) => <Cell key={`${d.group}-${d.label}`} fill={d.group === 'manutencao' ? SERIES.maintenance : SERIES.expenses} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export type ForecastRow = {
  month: string
  revenue: number
  maintenance: number
  planned: number
  expenses: number
  projected: number
  [key: string]: unknown
}

/** Lucro previsto por mês: receita contratada − manutenções (realizadas e previstas) − despesas. */
export function ForecastChart({ data, description }: { data: ForecastRow[]; description?: string }) {
  function Content({ active, payload }: RechartsTooltipProps) {
    const row = payload?.[0]?.payload as ForecastRow | undefined
    if (!active || !row) return null
    return (
      <TooltipBox
        title={row.month}
        items={[
          { label: 'Receita contratada', value: formatBRL(row.revenue) },
          { label: 'Manutenções realizadas', value: formatBRL(-row.maintenance) },
          { label: 'Manutenções previstas', value: formatBRL(-row.planned) },
          { label: 'Despesas', value: formatBRL(-row.expenses) },
          { label: 'Lucro previsto', value: formatBRL(row.projected), color: row.projected < 0 ? SERIES.negative : SERIES.positive },
        ]}
      />
    )
  }
  const signs = new Set(data.map((d) => d.projected < 0))
  return (
    <ChartCard
      title="Lucro previsto por mês"
      description={description}
      legend={[
        ...(signs.has(false) ? [{ label: 'Lucro', color: SERIES.positive }] : []),
        ...(signs.has(true) ? [{ label: 'Prejuízo', color: SERIES.negative }] : []),
      ]}
      rows={data}
      columns={[
        { key: 'month', label: 'Mês' },
        { key: 'revenue', label: 'Receita', format: 'money' },
        { key: 'maintenance', label: 'Manut. realizadas', format: 'money' },
        { key: 'planned', label: 'Manut. previstas', format: 'money' },
        { key: 'expenses', label: 'Despesas', format: 'money' },
        { key: 'projected', label: 'Lucro previsto', format: 'money' },
      ]}
    >
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          {grid}
          <XAxis dataKey="month" {...axisProps} />
          <YAxis {...moneyAxis} />
          <Tooltip cursor={{ fill: INK.cursor, stroke: 'none' }} content={Content} />
          <Bar dataKey="projected" name="Lucro previsto" maxBarSize={32}>
            {data.map((d) => (
              <Cell key={d.month} fill={d.projected < 0 ? SERIES.negative : SERIES.positive}
                // Ponta arredondada sempre na extremidade oposta à linha de base.
                radius={(d.projected < 0 ? [0, 0, 4, 4] : [4, 4, 0, 0]) as unknown as number} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export type FlowRow = {
  label: string
  title: string
  current: boolean
  revenue_expected: number
  expense_expected: number
  result_expected: number
  received: number
  expense_paid: number
  result_realized: number
  [key: string]: unknown
}

/**
 * Fluxo de um período a outro (semana ou mês): previsto (receita das parcelas × despesas
 * previstas) e realizado (recebido × pago), em dois gráficos com o mesmo eixo de tempo.
 * Receita prevista = dourado (contratada), recebido = azul, despesas = rosa em ambos.
 */
export function FlowCharts({ data, unit }: { data: FlowRow[]; unit: 'Semana' | 'Mês' }) {
  const current = data.find((d) => d.current)?.label
  // Faixa clara atrás do período atual, com o rótulo acima da área do gráfico.
  const marker = current ? (
    <ReferenceArea x1={current} x2={current} fill="rgba(244, 246, 248, 0.06)" stroke="none" ifOverflow="extendDomain"
      label={{ value: unit === 'Semana' ? 'esta semana' : 'este mês', position: 'top', fill: INK.muted, fontSize: 10 }} />
  ) : null
  function tooltip(rows: { key: keyof FlowRow; label: string; color?: string }[], resultKey: keyof FlowRow, resultLabel: string) {
    function Content({ active, payload }: RechartsTooltipProps) {
      const row = payload?.[0]?.payload as FlowRow | undefined
      if (!active || !row) return null
      const result = Number(row[resultKey])
      return (
        <TooltipBox
          title={`${unit} ${row.title}`}
          items={[
            ...rows.map((r) => ({ label: r.label, value: formatBRL(Number(row[r.key])), color: r.color })),
            { label: resultLabel, value: formatBRL(result) },
          ]}
        />
      )
    }
    return Content
  }
  const first = unit === 'Semana' ? 'Semana' : 'Mês'
  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="vehicle-flow">
      <ChartCard
        title="Previsto: receita × despesa"
        description="Receita das parcelas que vencem no período × manutenções (feitas e previstas) e despesas do período."
        legend={[{ label: 'Receita prevista', color: SERIES.revenue }, { label: 'Despesa prevista', color: SERIES.maintenance }]}
        rows={data}
        columns={[
          { key: 'title', label: first },
          { key: 'revenue_expected', label: 'Receita prevista', format: 'money' },
          { key: 'expense_expected', label: 'Despesa prevista', format: 'money' },
          { key: 'result_expected', label: 'Resultado previsto', format: 'money' },
        ]}
      >
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} barGap={2} margin={{ top: 20, right: 4, bottom: 0, left: 0 }}>
            {grid}
            <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
            <YAxis {...moneyAxis} />
            <Tooltip cursor={{ fill: INK.cursor, stroke: 'none' }}
              content={tooltip([{ key: 'revenue_expected', label: 'Receita prevista', color: SERIES.revenue }, { key: 'expense_expected', label: 'Despesa prevista', color: SERIES.maintenance }], 'result_expected', 'Resultado previsto')} />
            {marker}
            <Bar dataKey="revenue_expected" name="Receita prevista" fill={SERIES.revenue} {...bar} />
            <Bar dataKey="expense_expected" name="Despesa prevista" fill={SERIES.maintenance} {...bar} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
      <ChartCard
        title="Realizado: recebido × pago"
        description="Recebimentos × pagamentos de manutenções e despesas feitos no período."
        legend={[{ label: 'Recebido', color: SERIES.received }, { label: 'Despesas pagas', color: SERIES.maintenance }]}
        rows={data}
        columns={[
          { key: 'title', label: first },
          { key: 'received', label: 'Recebido', format: 'money' },
          { key: 'expense_paid', label: 'Despesas pagas', format: 'money' },
          { key: 'result_realized', label: 'Resultado realizado', format: 'money' },
        ]}
      >
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} barGap={2} margin={{ top: 20, right: 4, bottom: 0, left: 0 }}>
            {grid}
            <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
            <YAxis {...moneyAxis} />
            <Tooltip cursor={{ fill: INK.cursor, stroke: 'none' }}
              content={tooltip([{ key: 'received', label: 'Recebido', color: SERIES.received }, { key: 'expense_paid', label: 'Despesas pagas', color: SERIES.maintenance }], 'result_realized', 'Resultado realizado')} />
            {marker}
            <Bar dataKey="received" name="Recebido" fill={SERIES.received} {...bar} />
            <Bar dataKey="expense_paid" name="Despesas pagas" fill={SERIES.maintenance} {...bar} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  )
}
