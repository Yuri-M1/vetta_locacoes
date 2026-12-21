import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { todayISO } from '@/lib/br/date'
import { firstParam } from '@/lib/search'
import { emptyPlanned } from '@/modules/maintenance/form-values'
import { PlannedMaintenanceForm } from '@/modules/maintenance/planned-form'
import { getMaintenanceOptions } from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Prever manutenção' }

export default async function NewPlannedMaintenancePage({ searchParams }: PageProps<'/manutencao/previstas/nova'>) {
  await requirePermission('maintenance.manage')
  const sp = await searchParams
  const today = todayISO()
  const { vehicles, categories } = await getMaintenanceOptions()
  const vehicleId = firstParam(sp.veiculo)
  const date = firstParam(sp.data)
  const category = categories.find((c) => c.id === firstParam(sp.categoria) && c.active)
  const defaults = emptyPlanned(date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today ? date : today, vehicles.some((v) => v.id === vehicleId) ? vehicleId : '')
  if (category) {
    defaults.category_id = category.id
    defaults.kind = category.kind
    defaults.description = category.name
  }
  return (
    <>
      <PageHeader eyebrow="Manutenção" title="Prever manutenção" description="Registre um serviço que vai acontecer numa data futura para prever as despesas e o lucro do mês." />
      <PlannedMaintenanceForm defaults={defaults} options={{ vehicles, categories }} />
    </>
  )
}
