import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { emptyVehicle } from '@/modules/vehicles/form-values'
import { VehicleForm } from '@/modules/vehicles/vehicle-form'

export const metadata: Metadata = { title: 'Novo veículo' }

export default async function NewVehiclePage() {
  await requirePermission('vehicles.manage')
  return (
    <>
      <PageHeader eyebrow="Veículos" title="Novo veículo" description="As fotos e os documentos são enviados logo após o cadastro." />
      <VehicleForm defaults={emptyVehicle()} />
    </>
  )
}
