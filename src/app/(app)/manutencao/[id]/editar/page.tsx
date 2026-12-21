import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { todayISO } from '@/lib/br/date'
import { maintenanceToForm } from '@/modules/maintenance/form-values'
import { MaintenanceForm } from '@/modules/maintenance/maintenance-form'
import { getMaintenance, getMaintenanceOptions } from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Editar manutenção' }

export default async function EditMaintenancePage({ params }: PageProps<'/manutencao/[id]/editar'>) {
  await requirePermission('maintenance.manage')
  const { id } = await params
  const record = await getMaintenance(id)
  if (!record) notFound()
  if (record.payment_status === 'cancelado') redirect(`/manutencao/${id}`)
  const options = await getMaintenanceOptions(record.category_id)
  return (
    <>
      <PageHeader eyebrow={`Manutenção nº ${record.number}`} title="Editar manutenção" />
      <MaintenanceForm recordId={id} defaults={maintenanceToForm(record)} options={options} today={todayISO()} />
    </>
  )
}
