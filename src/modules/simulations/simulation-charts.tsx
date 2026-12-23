'use client'

import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
  type TooltipContentProps,
} from 'recharts'
import { ChartCard, INK, SERIES, TooltipBox, axisProps } from '@/components/dashboard/charts'
import { formatBRL, formatBRLCompact } from '@/lib/br/money'
import { durationLabel, formatPercent } from './format'
import type { ProjectionPoint } from './types'

const VEHICLE = SERIES.revenue
const BENCHMARK = SERIES.received

type PaybackRow = ProjectionPoint & { label: string; [key: string]: unknown }

/** Lucro acumulado do veículo × rendimento acumulado da aplicação sobre o mesmo valor, com a linha do investimento. */
export function PaybackChart({ data, payback, rate }: { data: ProjectionPoint[]; payback: number | null; rate: number }) {
  const rows: PaybackRow[] = data.map((d) => ({ ...d, label: d.month === 0 ? 'Compra' : `Mês ${d.month}` }))
  const investment = data[0]?.investment ?? 0
  const step = data.length > 61 ? 12 : 6
  function Content({ active, payload }: TooltipContentProps) {
    const row = payload?.[0]?.payload as PaybackRow | undefined
    if (!active || !row) return null
    return (
      <TooltipBox
        title={row.month === 0 ? 'Compra' : `Mês ${row.month} (${durationLabel(row.month)})`}
        items={[
          { label: 'Lucro acumulado do veículo', value: formatBRL(row.vehicle), color: VEHICLE },
          { label: 'Rendimento acumulado da aplicação', value: formatBRL(row.benchmark), color: BENCHMARK },
          { label: 'Falta para o payback', value: formatBRL(Math.max(0, investment - row.vehicle)) },
        ]}
      />
    )
  }
  return (
    <ChartCard
      title="Payback e comparação com a aplicação"
      description={`O veículo se paga quando o lucro acumulado alcança o valor de compra (${formatBRL(investment)}). Aplicação a ${formatPercent(rate)} ao mês, juros compostos.`}
      legend={[{ label: 'Lucro acumulado do veículo', color: VEHICLE }, { label: 'Rendimento acumulado da aplicação', color: BENCHMARK }]}
      rows={rows}
      columns={[{ key: 'label', label: 'Mês' }, { key: 'vehicle', label: 'Veículo (acumulado)', format: 'money' }, { key: 'benchmark', label: 'Aplicação (acumulado)', format: 'money' }]}
    >
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={rows} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={INK.grid} strokeWidth={1} />
          <XAxis dataKey="month" type="number" domain={[0, 'dataMax']} ticks={rows.filter((r) => r.month % step === 0).map((r) => r.month)}
            {...axisProps} tickFormatter={(m: number) => (m === 0 ? '0' : `${m}m`)} />
          <YAxis {...axisProps} width={88} tickFormatter={(v: number) => formatBRLCompact(v)} />
          <Tooltip cursor={{ stroke: INK.muted, strokeWidth: 1 }} content={Content} />
          <ReferenceLine y={investment} stroke={INK.muted} strokeDasharray="4 4"
            label={{ value: 'Valor de compra', position: 'insideTopLeft', fill: INK.muted, fontSize: 11 }} />
          {payback && payback <= (rows.at(-1)?.month ?? 0) && (
            <ReferenceLine x={payback} stroke={VEHICLE} strokeDasharray="2 4"
              label={{ value: `Payback: mês ${payback}`, position: 'insideTopRight', fill: INK.muted, fontSize: 11 }} />
          )}
          <Line type="linear" dataKey="vehicle" name="Veículo" stroke={VEHICLE} strokeWidth={2} dot={false}
            activeDot={{ r: 5, stroke: INK.surface, strokeWidth: 2 }} />
          <Line type="monotone" dataKey="benchmark" name="Aplicação" stroke={BENCHMARK} strokeWidth={2} dot={false}
            activeDot={{ r: 5, stroke: INK.surface, strokeWidth: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

export type ComparisonRow = { id: string; label: string; roi: number; rate: number; profit: number; payback: number | null; [key: string]: unknown }

/** Rentabilidade mensal de cada simulação; a cor diz se supera a aplicação de referência da própria simulação. */
export function SimulationComparisonChart({ data }: { data: ComparisonRow[] }) {
  const height = Math.max(120, data.length * 34 + 28)
  const rates = new Set(data.map((d) => d.rate))
  const commonRate = rates.size === 1 ? data[0]?.rate : null
  const kinds = new Set(data.map((d) => d.roi >= d.rate))
  function Content({ active, payload }: TooltipContentProps) {
    const row = payload?.[0]?.payload as ComparisonRow | undefined
    if (!active || !row) return null
    return (
      <TooltipBox
        title={row.label}
        items={[
          { label: 'Rentabilidade', value: `${formatPercent(row.roi)} a.m.`, color: row.roi >= row.rate ? SERIES.positive : SERIES.negative },
          { label: 'Aplicação de referência', value: `${formatPercent(row.rate)} a.m.` },
          { label: 'Lucro mensal', value: formatBRL(row.profit) },
          { label: 'Payback', value: row.payback ? `mês ${row.payback}` : 'sem payback' },
        ]}
      />
    )
  }
  return (
    <ChartCard
      title="Rentabilidade mensal sobre o valor de compra"
      description={commonRate != null ? `A linha tracejada é a aplicação de referência (${formatPercent(commonRate)} ao mês).` : 'Cada simulação é comparada com a sua aplicação de referência.'}
      legend={[
        ...(kinds.has(true) ? [{ label: 'Rende mais que a aplicação', color: SERIES.positive }] : []),
        ...(kinds.has(false) ? [{ label: 'Rende menos que a aplicação', color: SERIES.negative }] : []),
      ]}
      rows={data}
      columns={[
        { key: 'label', label: 'Simulação' },
        { key: 'roi', label: '% a.m.', format: 'percent' },
        { key: 'rate', label: 'Aplicação % a.m.', format: 'percent' },
        { key: 'profit', label: 'Lucro mensal', format: 'money' },
      ]}
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid horizontal={false} stroke={INK.grid} strokeWidth={1} />
          <XAxis type="number" {...axisProps} domain={[(min: number) => Math.min(0, Math.floor(min)), (max: number) => Math.max(Math.ceil(max), Math.ceil(commonRate ?? 0))]}
            tickFormatter={(v: number) => `${v.toLocaleString('pt-BR')}%`} />
          <YAxis type="category" dataKey="label" {...axisProps} width={136} tickFormatter={(v: string) => (v.length > 20 ? `${v.slice(0, 19)}…` : v)} />
          <Tooltip cursor={{ fill: INK.cursor, stroke: 'none' }} content={Content} />
          {commonRate != null && <ReferenceLine x={commonRate} stroke={INK.muted} strokeDasharray="4 4" />}
          <Bar dataKey="roi" name="Rentabilidade" maxBarSize={20} radius={[0, 4, 4, 0]}>
            {data.map((d) => <Cell key={d.id} fill={d.roi >= d.rate ? SERIES.positive : SERIES.negative} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

type WealthRow = ProjectionPoint & { label: string; diff: number; [key: string]: unknown }

/**
 * Patrimônio mês a mês: locação (lucro acumulado + valor do veículo depreciado) × aplicação
 * (valor de compra com juros compostos). A linha tracejada é o valor do veículo.
 */
export function WealthChart({ data, payback, overtake }: { data: ProjectionPoint[]; payback: number | null; overtake: number | null }) {
  const rows: WealthRow[] = data.map((d) => ({ ...d, label: d.month === 0 ? 'Compra' : `Mês ${d.month}`, diff: d.rental_wealth - d.benchmark_wealth }))
  const last = rows.at(-1)?.month ?? 0
  const step = data.length > 61 ? 12 : 6
  function Content({ active, payload }: TooltipContentProps) {
    const row = payload?.[0]?.payload as WealthRow | undefined
    if (!active || !row) return null
    return (
      <TooltipBox
        title={row.month === 0 ? 'Compra' : `Mês ${row.month} (${durationLabel(row.month)})`}
        items={[
          { label: 'Locação: lucro + veículo', value: formatBRL(row.rental_wealth), color: VEHICLE },
          { label: 'Aplicação: capital + juros', value: formatBRL(row.benchmark_wealth), color: BENCHMARK },
          { label: 'Valor do veículo', value: formatBRL(row.vehicle_value), color: INK.muted },
          { label: row.diff >= 0 ? 'Vantagem da locação' : 'Vantagem da aplicação', value: formatBRL(Math.abs(row.diff)) },
        ]}
      />
    )
  }
  return (
    <ChartCard
      title="Patrimônio: locação × aplicação"
      description="Locação = lucro acumulado do aluguel + valor do veículo depreciado. Aplicação = o mesmo valor de compra rendendo juros compostos."
      legend={[
        { label: 'Locação (lucro + veículo)', color: VEHICLE },
        { label: 'Aplicação (capital + juros)', color: BENCHMARK },
        { label: 'Valor do veículo', color: INK.muted },
      ]}
      rows={rows}
      columns={[
        { key: 'label', label: 'Mês' },
        { key: 'vehicle', label: 'Lucro acumulado', format: 'money' },
        { key: 'vehicle_value', label: 'Valor do veículo', format: 'money' },
        { key: 'rental_wealth', label: 'Locação (total)', format: 'money' },
        { key: 'benchmark_wealth', label: 'Aplicação (total)', format: 'money' },
      ]}
    >
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={rows} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={INK.grid} strokeWidth={1} />
          <XAxis dataKey="month" type="number" domain={[0, 'dataMax']} ticks={rows.filter((r) => r.month % step === 0).map((r) => r.month)}
            {...axisProps} tickFormatter={(m: number) => (m === 0 ? '0' : `${m}m`)} />
          <YAxis {...axisProps} width={88} domain={[0, 'auto']} tickFormatter={(v: number) => formatBRLCompact(v)} />
          <Tooltip cursor={{ stroke: INK.muted, strokeWidth: 1 }} content={Content} />
          {payback && payback <= last && (
            <ReferenceLine x={payback} stroke={INK.muted} strokeDasharray="2 4"
              label={{ value: `Payback: mês ${payback}`, position: 'insideTopLeft', fill: INK.muted, fontSize: 11 }} />
          )}
          {overtake && overtake <= last && (
            <ReferenceLine x={overtake} stroke={BENCHMARK} strokeDasharray="2 4"
              label={{ value: `Aplicação passa: mês ${overtake}`, position: 'insideBottomRight', fill: INK.muted, fontSize: 11 }} />
          )}
          <Line type="monotone" dataKey="vehicle_value" name="Valor do veículo" stroke={INK.muted} strokeWidth={1.5} strokeDasharray="5 4" dot={false}
            activeDot={false} />
          <Line type="monotone" dataKey="rental_wealth" name="Locação" stroke={VEHICLE} strokeWidth={2} dot={false}
            activeDot={{ r: 5, stroke: INK.surface, strokeWidth: 2 }} />
          <Line type="monotone" dataKey="benchmark_wealth" name="Aplicação" stroke={BENCHMARK} strokeWidth={2} dot={false}
            activeDot={{ r: 5, stroke: INK.surface, strokeWidth: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}
