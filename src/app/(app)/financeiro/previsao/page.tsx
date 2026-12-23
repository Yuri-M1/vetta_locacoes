import type { Metadata } from 'next'
import Link from 'next/link'
import { CalendarPlus, Repeat } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/layout/page-header'
import { UrlSelect } from '@/components/common/url-select'
import { ForecastChart, type ForecastRow } from '@/components/dashboard/charts'
import { ExpenseMiniList } from '@/components/finance/expense-mini-list'
import { StatCard } from '@/components/finance/stat-card'
import { PlannedList } from '@/components/maintenance/planned-list'
import { formatDate, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { monthLabel } from '@/lib/periods'
import { firstParam } from '@/lib/search'
import { cn } from '@/lib/utils'
import { getForecast, getVehicleOptions, listPendingExpenses } from '@/modules/finance/queries'
import { listPlannedMaintenance } from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Previsão financeira' }

const HORIZONS = ['3', '12'] as const
const cents = (n: number | string | null) => Math.round(Number(n ?? 0) * 100)
const sum = (rows: ForecastRow[], key: keyof ForecastRow) => rows.reduce((s, r) => s + cents(r[key] as number), 0) / 100

/** Último dia do mês que fica `offset` meses depois do mês de `date` (AAAA-MM-DD). */
function monthEnd(date: string, offset: number) {
  const [y, m] = date.split('-').map(Number)
  const last = new Date(Date.UTC(y, m + offset, 0))
  return last.toISOString().slice(0, 10)
}

export default async function ForecastPage({ searchParams }: PageProps<'/financeiro/previsao'>) {
  const profile = await requirePermission('finance.view')
  const sp = await searchParams
  const today = todayISO()
  const horizonParam = firstParam(sp.meses)
  const months = horizonParam === '3' ? 3 : horizonParam === '12' ? 12 : 6
  const vehicleParam = firstParam(sp.veiculo)
  const vehicleId = vehicleParam && /^[0-9a-f-]{36}$/i.test(vehicleParam) ? vehicleParam : undefined
  const period = { from: `${today.slice(0, 7)}-01`, to: monthEnd(today, months) }

  const [forecast, vehicles, planned, pending] = await Promise.all([
    getForecast(period, vehicleId),
    getVehicleOptions(),
    listPlannedMaintenance({ vehicleId, until: period.to, limit: 30 }),
    listPendingExpenses(period, vehicleId),
  ])
  const rows: ForecastRow[] = forecast.map((f) => ({
    month: monthLabel(f.month),
    revenue: Number(f.revenue),
    maintenance: Number(f.maintenance),
    planned: Number(f.maintenance_planned),
    expenses: Number(f.expenses),
    projected: Number(f.result_projected),
    open: Number(f.receivable_open),
  }))
  const revenue = sum(rows, 'revenue')
  const costs = (cents(sum(rows, 'maintenance')) + cents(sum(rows, 'planned')) + cents(sum(rows, 'expenses'))) / 100
  const projected = sum(rows, 'projected')
  const planned$ = sum(rows, 'planned')
  const vehicle = vehicles.find((v) => v.id === vehicleId)
  const canManage = can(profile.role, 'finance.manage')
  const range = `${formatDate(period.from)} a ${formatDate(period.to)}`

  return (
    <>
      <PageHeader eyebrow="Financeiro" title="Previsão financeira"
        description={`${range}${vehicle ? ` · ${formatPlate(vehicle.plate)}` : ' · toda a frota'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {canManage && <Button asChild variant="outline"><Link href={`/financeiro/despesas/nova?tipo=recorrente${vehicleId ? `&veiculo=${vehicleId}` : ''}`}><Repeat /> Despesa recorrente</Link></Button>}
            <Button asChild variant="outline"><Link href={`/manutencao/previstas/nova${vehicleId ? `?veiculo=${vehicleId}` : ''}`}><CalendarPlus /> Prever manutenção</Link></Button>
          </div>
        } />

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <UrlSelect param="meses" label="Horizonte" allLabel="Este mês e os próximos 6"
          options={HORIZONS.map((h) => ({ value: h, label: `Este mês e os próximos ${h}` }))} />
        <UrlSelect param="veiculo" label="Veículo" allLabel="Toda a frota"
          options={vehicles.map((v) => ({ value: v.id, label: `${formatPlate(v.plate)} · ${v.brand} ${v.model}` }))} />
      </div>

      <ul className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <li><StatCard label="Receita contratada" value={formatBRL(revenue)} detail="parcelas com vencimento no período" /></li>
        <li><StatCard label="Custos previstos" value={formatBRL(costs)} detail="manutenções e despesas" /></li>
        <li><StatCard label="Manutenções previstas" value={formatBRL(planned$)} detail={`${planned.total} em aberto até ${formatDate(period.to)}`} /></li>
        <li><StatCard label="Lucro previsto" value={formatBRL(projected)} tone={projected < 0 ? 'negative' : 'positive'} detail="receita − custos" /></li>
      </ul>

      <ForecastChart data={rows}
        description="Receita das parcelas já geradas menos manutenções realizadas, manutenções previstas e despesas (incluindo as recorrentes). Cauções ficam fora." />

      <Card className="mt-4"><CardContent>
        <h2 className="mb-2 text-sm font-semibold text-signal">Mês a mês</h2>
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm" data-testid="forecast-table">
            <caption className="sr-only">Previsão mês a mês</caption>
            <thead className="text-xs text-muted-foreground">
              <tr>
                {['Mês', 'Receita', 'A receber', 'Manut. realizadas', 'Manut. previstas', 'Despesas', 'Lucro previsto'].map((h, i) => (
                  <th key={h} scope="col" className={cn('px-2 py-1.5 font-medium', i ? 'text-right' : 'text-left')}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.month} className="border-t border-border">
                  <th scope="row" className="px-2 py-1.5 text-left font-normal">{r.month}</th>
                  {[r.revenue, r.open as number, -r.maintenance, -r.planned, -r.expenses].map((v, i) => (
                    <td key={i} className="px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{formatBRL(v)}</td>
                  ))}
                  <td className={cn('px-2 py-1.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap', r.projected < 0 ? 'text-negative' : 'text-positive')}>{formatBRL(r.projected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Manutenções previstas com data já passada e ainda em aberto contam no mês atual. A receita considera só as parcelas já geradas: renovações e novas locações ainda não entram.
        </p>
      </CardContent></Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-base font-semibold">Manutenções previstas</h2>
          {planned.items.length
            ? <PlannedList items={planned.items} today={today} showVehicle={!vehicleId} />
            : <p className="text-sm text-muted-foreground">Nenhuma manutenção prevista no período.</p>}
        </section>
        <section>
          <h2 className="mb-2 text-base font-semibold">Despesas a pagar no período</h2>
          {pending.items.length
            ? <ExpenseMiniList items={pending.items} today={today} />
            : <p className="text-sm text-muted-foreground">Nenhuma despesa a pagar no período.</p>}
          {pending.total > pending.items.length && (
            <p className="mt-2 text-xs text-muted-foreground">Mostrando {pending.items.length} de {pending.total}. <Link href="/financeiro/despesas?situacao=pendentes" className="underline">Ver todas</Link>.</p>
          )}
        </section>
      </div>
    </>
  )
}
