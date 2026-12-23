import type { Metadata } from 'next'
import Link from 'next/link'
import { Calculator, ChevronRight, Plus } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { UrlSelect } from '@/components/common/url-select'
import { formatBRL } from '@/lib/br/money'
import { cn } from '@/lib/utils'
import { formatPercent } from '@/modules/simulations/format'
import { getSimulationTypeSummary, listSimulations, SIMULATION_ORDERS, type SimulationOrder } from '@/modules/simulations/queries'
import { vehicleTypeOptions } from '@/modules/vehicle-types/queries'
import { VehicleTypeIcon } from '@/components/common/vehicle-type-icon'
import { paybackLabel } from '@/modules/simulations/format'
import { SimulationComparisonChart, type ComparisonRow } from '@/modules/simulations/simulation-charts'

export const metadata: Metadata = { title: 'Simulações de locação' }

const tone = (v: number | null | undefined) => ((v ?? 0) < 0 ? 'text-negative' : 'text-positive')
const signed = (v: number) => `${v > 0 ? '+' : ''}${formatBRL(v)}`

export default async function SimulationsPage({ searchParams }: PageProps<'/simulacoes'>) {
  await requirePermission('simulations.manage')
  const { ordem, tipo } = await searchParams
  const order: SimulationOrder = typeof ordem === 'string' && ordem in SIMULATION_ORDERS ? (ordem as SimulationOrder) : 'rentabilidade'
  const typeId = typeof tipo === 'string' ? tipo : undefined
  const [list, summary, types] = await Promise.all([listSimulations(order, typeId), getSimulationTypeSummary(), vehicleTypeOptions()])
  const chartRows: ComparisonRow[] = list
    .filter((s) => s.metrics)
    .map((s) => ({
      id: s.id,
      label: `${s.vehicle_model} ${s.model_year}`,
      roi: s.metrics?.roi_month_pct ?? 0,
      rate: s.metrics?.benchmark_rate ?? 0,
      profit: s.metrics?.profit_month ?? 0,
      payback: s.metrics?.payback_months ?? null,
    }))

  return (
    <>
      <PageHeader eyebrow="Gestão" title="Simulações de locação"
        description="Compare carros, motos e utilitários antes de comprar: lucro, rentabilidade sobre o valor de compra, payback e o quanto renderia o mesmo dinheiro numa aplicação."
        actions={<Button asChild><Link href="/simulacoes/nova"><Plus /> Nova simulação</Link></Button>} />

      {summary.length > 1 && !typeId && (
        <section aria-labelledby="sim-types-title" className="mb-6 grid gap-3">
          <div>
            <h2 id="sim-types-title" className="text-base font-semibold">Comparação por tipo de veículo</h2>
            <p className="text-xs text-muted-foreground">Média das simulações de cada tipo. Rentabilidade = lucro mensal ÷ valor de compra.</p>
          </div>
          <div className="overflow-x-auto rounded-xl bg-card shadow-card ring-1 ring-foreground/10">
            <table className="w-full min-w-[40rem] text-sm">
              <caption className="sr-only">Médias das simulações por tipo de veículo</caption>
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left font-medium">Tipo</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Compra média</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Aluguel/semana</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Lucro médio/mês</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">% a.m. média</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Melhor % a.m.</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Melhor payback</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((t) => {
                  const num = 'px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap'
                  return (
                    <tr key={t.vehicle_type_id} className="border-t border-border">
                      <th scope="row" className="px-4 py-3 text-left font-normal">
                        <Link href={`/simulacoes?tipo=${t.vehicle_type_id}`} className="inline-flex items-center gap-2 font-medium hover:underline">
                          <VehicleTypeIcon kind={t.base_kind} className="size-4 text-signal" aria-hidden />{t.vehicle_type_name}
                        </Link>
                        <span className="block text-xs text-muted-foreground">{t.simulations} {t.simulations === 1 ? 'simulação' : 'simulações'}</span>
                      </th>
                      <td className={num}>{formatBRL(t.avg_purchase_price)}</td>
                      <td className={num}>{formatBRL(t.avg_weekly_rent)}</td>
                      <td className={cn(num, tone(t.avg_profit_month))}>{formatBRL(t.avg_profit_month)}</td>
                      <td className={num}>{formatPercent(t.avg_roi_month_pct)}</td>
                      <td className={num}>{formatPercent(t.best_roi_month_pct)}</td>
                      <td className={cn(num, 'pr-4')}>{paybackLabel(t.best_payback_months).value}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {list.length === 0 ? (
        <EmptyState icon={Calculator} title="Nenhuma simulação"
          description="Cadastre um veículo com o valor de compra, as despesas e o aluguel semanal para ver se o investimento compensa."
          action={<Button asChild><Link href="/simulacoes/nova"><Plus /> Nova simulação</Link></Button>} />
      ) : (
        <div className="grid gap-6">
          {chartRows.length > 1 && <SimulationComparisonChart data={chartRows} />}

          <section aria-labelledby="sim-list-title" className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="sim-list-title" className="text-base font-semibold">{list.length} {list.length === 1 ? 'simulação' : 'simulações'}</h2>
              <div className="flex flex-wrap gap-2">
              {types.length > 1 && (
                <UrlSelect param="tipo" label="Filtrar por tipo de veículo" allLabel="Todos os tipos" className="w-auto"
                  options={types.map((t) => ({ value: t.id, label: t.name }))} />
              )}
              <UrlSelect param="ordem" label="Ordenar simulações" allLabel={SIMULATION_ORDERS.rentabilidade} className="w-auto"
                options={Object.entries(SIMULATION_ORDERS).filter(([v]) => v !== 'rentabilidade').map(([value, label]) => ({ value, label }))} />
              </div>
            </div>

            {/* Celular: cartões */}
            <ul className="grid gap-2 md:hidden">
              {list.map((s) => {
                const m = s.metrics
                return (
                  <li key={s.id}>
                    <Link href={`/simulacoes/${s.id}`} className="flex items-center gap-3 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{s.vehicle_model} {s.model_year}</span>
                        <span className="block text-xs text-muted-foreground">{s.vehicle_types?.name} · {s.app_category} · compra {formatBRL(s.purchase_price)}</span>
                        <span className="block text-xs text-muted-foreground">Payback: {m?.payback_months ? `mês ${m.payback_months}` : 'sem payback'}</span>
                        {m?.payback_wealth_diff != null && (
                          <span className="block text-xs text-muted-foreground">
                            Patrimônio no payback × aplicação: <span className={tone(m.payback_wealth_diff)}>{signed(m.payback_wealth_diff)}</span>
                          </span>
                        )}
                      </span>
                      <span className="text-right">
                        <span className={cn('block font-mono text-sm font-semibold tabular-nums', tone(m?.profit_month))}>{formatBRL(m?.profit_month)}</span>
                        <span className="block font-mono text-xs text-muted-foreground tabular-nums">{formatPercent(m?.roi_month_pct)} a.m.</span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                )
              })}
            </ul>

            {/* Tela grande: tabela comparativa */}
            <div className="hidden overflow-x-auto rounded-xl bg-card shadow-card ring-1 ring-foreground/10 md:block">
              <table className="w-full text-sm">
                <caption className="sr-only">Comparação das simulações de locação</caption>
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-left font-medium">Simulação</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Compra</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Aluguel/semana</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Lucro mensal</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">% a.m.</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Lucro anual</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">% a.a.</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Payback</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">× Aplicação/mês</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Patrimônio no payback</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((s) => {
                    const m = s.metrics
                    const num = 'px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap'
                    return (
                      <tr key={s.id} className="border-t border-border hover:bg-secondary/40">
                        <th scope="row" className="px-4 py-3 text-left font-normal">
                          <Link href={`/simulacoes/${s.id}`} className="font-medium hover:underline">{s.vehicle_model} {s.model_year}</Link>
                          <span className="flex items-center gap-1 text-xs text-muted-foreground"><VehicleTypeIcon kind={s.vehicle_types?.base_kind} className="size-3.5" aria-label={s.vehicle_types?.name ?? 'Veículo'} />{s.app_category} · nº {s.number}</span>
                        </th>
                        <td className={num}>{formatBRL(s.purchase_price)}</td>
                        <td className={num}>{formatBRL(s.weekly_rent)}</td>
                        <td className={cn(num, tone(m?.profit_month))}>{formatBRL(m?.profit_month)}</td>
                        <td className={num}>{formatPercent(m?.roi_month_pct)}</td>
                        <td className={cn(num, tone(m?.profit_year))}>{formatBRL(m?.profit_year)}</td>
                        <td className={num}>{formatPercent(m?.roi_year_pct)}</td>
                        <td className={num}>{m?.payback_months ? `mês ${m.payback_months}` : '—'}</td>
                        <td className={cn(num, tone(m?.benchmark_diff_month))}>
                          {signed(m?.benchmark_diff_month ?? 0)}
                          <span className="block text-xs text-muted-foreground">a {formatPercent(m?.benchmark_rate)} a.m.</span>
                        </td>
                        <td className={cn(num, 'pr-4', m?.payback_wealth_diff != null && tone(m.payback_wealth_diff))}>
                          {m?.payback_wealth_diff != null ? signed(m.payback_wealth_diff) : '—'}
                          <span className="block text-xs text-muted-foreground">
                            {m?.wealth_overtake_month ? `aplicação passa no mês ${m.wealth_overtake_month}` : m?.wealth_lead_month ? 'locação à frente por 10 anos' : 'aplicação sempre à frente'}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Rentabilidade = lucro ÷ valor de compra. “× Aplicação” é o lucro mensal do veículo menos o que o mesmo valor renderia na aplicação de referência. “Patrimônio no payback” compara, no mês do payback, o aluguel recebido mais o veículo depreciado com o valor de compra aplicado a juros compostos.
            </p>
          </section>
        </div>
      )}
    </>
  )
}
