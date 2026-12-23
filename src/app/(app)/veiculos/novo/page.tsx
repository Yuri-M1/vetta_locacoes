import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { emptyVehicle } from '@/modules/vehicles/form-values'
import { VehicleForm } from '@/modules/vehicles/vehicle-form'
import { vehicleTypeOptions } from '@/modules/vehicle-types/queries'

export const metadata: Metadata = { title: 'Novo veículo' }

export default async function NewVehiclePage() {
  await requirePermission('vehicles.manage')
  const types = await vehicleTypeOptions()
  return (
    <>
      <PageHeader eyebrow="Veículos" title="Novo veículo" description="Carro, moto ou utilitário. As fotos e os documentos são enviados logo após o cadastro." />
      <VehicleForm defaults={emptyVehicle(types[0]?.id)} types={types} />
    </>
  )
}
