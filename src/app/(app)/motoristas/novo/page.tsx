import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { DriverForm } from '@/modules/drivers/driver-form'
import { EMPTY_DRIVER } from '@/modules/drivers/form-values'

export const metadata: Metadata = { title: 'Novo motorista' }

export default async function NewDriverPage() {
  await requirePermission('drivers.manage')
  return (
    <>
      <PageHeader eyebrow="Motoristas" title="Novo motorista" description="As fotos dos documentos são enviadas logo após o cadastro." />
      <DriverForm defaults={EMPTY_DRIVER} />
    </>
  )
}
