import type { Metadata } from 'next'
import Link from 'next/link'
import { Plus, Wrench } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { PeriodFilter } from '@/components/common/period-filter'
import { UrlSelect } from '@/components/common/url-select'
import { AmountRow } from '@/components/finance/stat-card'
import { MaintenanceAlerts } from '@/components/maintenance/maintenance-alerts'
import { MaintenanceList } from '@/components/maintenance/maintenance-list'
import { todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { MAINTENANCE_KINDS } from '@/lib/labels'
import { parsePeriod, periodLabel } from '@/lib/periods'
import { firstParam } from '@/lib/search'
import { getVehicleOptions } from '@/modules/finance/queries'
import {
  getMaintenanceAlerts, getMaintenanceByCategory, getMaintenanceOptions, listMaintenance, MAINTENANCE_FILTERS, PAGE_SIZE,
} from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Manutenção' }

export default async function MaintenancePage({ searchParams }: PageProps<'/manutencao'>) {
  await requirePermission('maintenance.manage')
  const sp = await searchParams
  const q = firstParam(sp.q)
  const filter = firstParam(sp.situacao)
  const vehicleId = firstParam(sp.veiculo)
  const categoryId = firstParam(sp.categoria)
  const page = parsePage(sp.pagina)
  const period = parsePeriod({ periodo: firstParam(sp.periodo), de: firstParam(sp.de), ate: firstParam(sp.ate) }, todayISO())
  const uuid = /^[0-9a-f-]{36}$/i
  const vId = vehicleId && uuid.test(vehicleId) ? vehicleId : undefined
  const cId = categoryId && uuid.test(categoryId) ? categoryId : undefined
  // "A pagar" mostra todas as pendências, de qualquer data.
  const usePeriod = filter !== 'a_pagar'

  const [{ items, total }, byCategory, alerts, vehicles, { categories }] = await Promise.all([
    listMaintenance({ q, filter, page, period: usePeriod ? period : null, vehicleId: vId, categoryId: cId }),
    getMaintenanceByCategory(period, vId),
    getMaintenanceAlerts(vId),
    getVehicleOptions(),
    getMaintenanceOptions(),
  ])
  const totalCost = byCategory.reduce((s, c) => s + Math.round(Number(c.total) * 100), 0) / 100
  const newHref = `/manutencao/nova${vId ? `?veiculo=${vId}` : ''}`

  return (
    <>
      <PageHeader eyebrow="Frota" title="Manutenção" description={`${periodLabel(period)} · ${formatBRL(totalCost)} em manutenções`}
        actions={<Button asChild><Link href={newHref}><Plus /> Registrar manutenção</Link></Button>} />

      {alerts.length > 0 && (
        <section className="mb-5">
          <h2 className="mb-2 text-base font-semibold">Preventivas vencidas ou próximas</h2>
          <MaintenanceAlerts alerts={alerts} showVehicle={!vId} limit={8} />
          {alerts.length > 8 && <p className="mt-2 text-xs text-muted-foreground">Mais {alerts.length - 8} alerta(s). Filtre por veículo para ver todos.</p>}
        </section>
      )}

      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <UrlSelect param="veiculo" label="Veículo" allLabel="Todos os veículos" options={vehicles.map((v) => ({ value: v.id, label: `${formatPlate(v.plate)} · ${v.brand} ${v.model}` }))} />
        <UrlSelect param="categoria" label="Categoria" allLabel="Todas as categorias" options={categories.map((c) => ({ value: c.id, label: c.name }))} />
      </div>
      {usePeriod && <PeriodFilter period={period} className="mb-3" />}

      {byCategory.length > 0 && (
        <Card className="mb-4"><CardContent>
          <h2 className="mb-2 text-sm font-semibold text-gold">Custos por categoria no período</h2>
          {byCategory.map((c) => (
            <AmountRow key={`${c.category_id}-${c.kind}`} label={`${c.category_name} · ${MAINTENANCE_KINDS[c.kind]} (${c.records})`} value={formatBRL(c.total)} />
          ))}
          <AmountRow label="Total" value={formatBRL(totalCost)} strong />
        </CardContent></Card>
      )}

      <ListToolbar placeholder="Buscar por placa, descrição ou oficina" filters={[...MAINTENANCE_FILTERS]} />
      {items.length === 0 ? (
        <EmptyState icon={Wrench} title="Nenhuma manutenção encontrada" description="Registre serviços preventivos e corretivos com custos, notas e fotos."
          action={<Button asChild><Link href={newHref}><Plus /> Registrar manutenção</Link></Button>} />
      ) : (
        <>
          <MaintenanceList items={items} showVehicle={!vId} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/manutencao"
            params={{ q, situacao: filter, veiculo: vId, categoria: cId, periodo: usePeriod ? period.preset : undefined, de: usePeriod && period.preset === 'personalizado' ? period.from : undefined, ate: usePeriod && period.preset === 'personalizado' ? period.to : undefined }} />
        </>
      )}
    </>
  )
}
