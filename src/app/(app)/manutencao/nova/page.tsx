import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { todayISO } from '@/lib/br/date'
import { firstParam } from '@/lib/search'
import { emptyMaintenance } from '@/modules/maintenance/form-values'
import { MaintenanceForm } from '@/modules/maintenance/maintenance-form'
import { getMaintenanceOptions } from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Registrar manutenção' }

export default async function NewMaintenancePage({ searchParams }: PageProps<'/manutencao/nova'>) {
  await requirePermission('maintenance.manage')
  const sp = await searchParams
  const today = todayISO()
  const options = await getMaintenanceOptions()
  const vehicleId = firstParam(sp.veiculo)
  const category = options.categories.find((c) => c.id === firstParam(sp.categoria) && c.active)
  const defaults = emptyMaintenance(today, options.vehicles.some((v) => v.id === vehicleId) ? vehicleId : '')
  if (category) {
    defaults.category_id = category.id
    defaults.kind = category.kind
  }
  return (
    <>
      <PageHeader eyebrow="Manutenção" title="Registrar manutenção" description="A quilometragem informada atualiza o veículo e os alertas preventivos." />
      <MaintenanceForm defaults={defaults} options={options} today={today} />
    </>
  )
}
