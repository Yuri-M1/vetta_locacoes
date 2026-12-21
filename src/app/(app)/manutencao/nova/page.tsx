import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { todayISO } from '@/lib/br/date'
import { firstParam } from '@/lib/search'
import { emptyMaintenance } from '@/modules/maintenance/form-values'
import { MaintenanceForm } from '@/modules/maintenance/maintenance-form'
import { getMaintenanceOptions, getPlannedMaintenance } from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Registrar manutenção' }

export default async function NewMaintenancePage({ searchParams }: PageProps<'/manutencao/nova'>) {
  await requirePermission('maintenance.manage')
  const sp = await searchParams
  const today = todayISO()
  const plannedId = firstParam(sp.prevista)
  const found = plannedId ? await getPlannedMaintenance(plannedId) : null
  const planned = found?.status === 'prevista' ? found : null
  const options = await getMaintenanceOptions(planned?.category_id)
  const vehicleId = planned?.vehicle_id ?? firstParam(sp.veiculo)
  const category = planned
    ? options.categories.find((c) => c.id === planned.category_id)
    : options.categories.find((c) => c.id === firstParam(sp.categoria) && c.active)
  const defaults = emptyMaintenance(today, options.vehicles.some((v) => v.id === vehicleId) ? vehicleId : '')
  if (category) {
    defaults.category_id = category.id
    defaults.kind = category.kind
  }
  if (planned) {
    // Pré-preenche com a previsão. Custos e km ficam em branco: são os valores reais do serviço.
    defaults.planned_maintenance_id = planned.id
    defaults.kind = planned.kind
    defaults.description = planned.description
    defaults.supplier = planned.supplier ?? ''
  }
  return (
    <>
      <PageHeader eyebrow="Manutenção" title="Registrar manutenção" description="A quilometragem informada atualiza o veículo e os alertas preventivos." />
      <MaintenanceForm defaults={defaults} options={options} today={today}
        planned={planned ? { id: planned.id, number: planned.number, description: planned.description, planned_date: planned.planned_date, estimated_amount: planned.estimated_amount } : undefined} />
    </>
  )
}
