import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { formatPlate } from '@/lib/br/vehicle'
import { vehicleToForm } from '@/modules/vehicles/form-values'
import { VehicleForm } from '@/modules/vehicles/vehicle-form'
import { vehicleTypeOptions } from '@/modules/vehicle-types/queries'

export const metadata: Metadata = { title: 'Editar veículo' }

export default async function EditVehiclePage({ params }: PageProps<'/veiculos/[id]/editar'>) {
  await requirePermission('vehicles.manage')
  const { id } = await params
  const supabase = await createClient()
  const { data: vehicle } = await supabase.from('vehicles').select('*').eq('id', id).is('deleted_at', null).maybeSingle()
  if (!vehicle) notFound()
  const types = await vehicleTypeOptions(vehicle.vehicle_type_id)

  return (
    <>
      <PageHeader eyebrow="Editar veículo" title={`${vehicle.brand} ${vehicle.model} · ${formatPlate(vehicle.plate)}`} />
      <VehicleForm vehicleId={vehicle.id} defaults={vehicleToForm(vehicle)} types={types} />
    </>
  )
}
