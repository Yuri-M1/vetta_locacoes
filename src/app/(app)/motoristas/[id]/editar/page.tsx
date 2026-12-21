import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { DriverForm } from '@/modules/drivers/driver-form'
import { driverToForm } from '@/modules/drivers/form-values'

export const metadata: Metadata = { title: 'Editar motorista' }

export default async function EditDriverPage({ params }: PageProps<'/motoristas/[id]/editar'>) {
  await requirePermission('drivers.manage')
  const { id } = await params
  const supabase = await createClient()
  const { data: driver } = await supabase.from('drivers').select('*').eq('id', id).is('deleted_at', null).maybeSingle()
  if (!driver) notFound()

  return (
    <>
      <PageHeader eyebrow="Editar motorista" title={driver.full_name} />
      <DriverForm driverId={driver.id} defaults={driverToForm(driver)} />
    </>
  )
}
