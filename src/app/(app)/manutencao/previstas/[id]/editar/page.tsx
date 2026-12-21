import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { plannedToForm } from '@/modules/maintenance/form-values'
import { PlannedMaintenanceForm } from '@/modules/maintenance/planned-form'
import { getMaintenanceOptions, getPlannedMaintenance } from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Editar manutenção prevista' }

export default async function EditPlannedMaintenancePage({ params }: PageProps<'/manutencao/previstas/[id]/editar'>) {
  await requirePermission('maintenance.manage')
  const { id } = await params
  const planned = await getPlannedMaintenance(id)
  if (!planned) notFound()
  if (planned.status !== 'prevista') redirect(`/manutencao/previstas/${id}`)
  const { vehicles, categories } = await getMaintenanceOptions(planned.category_id)
  return (
    <>
      <PageHeader eyebrow={`Previsão nº ${planned.number}`} title="Editar manutenção prevista" />
      <PlannedMaintenanceForm plannedId={id} defaults={plannedToForm(planned)} options={{ vehicles, categories }} />
    </>
  )
}
