import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { todayISO } from '@/lib/br/date'
import { formatRentalNumber, isPreActive } from '@/lib/rentals'
import { rentalToForm } from '@/modules/rentals/form-values'
import { getRentalOptions } from '@/modules/rentals/queries'
import { RentalForm } from '@/modules/rentals/rental-form'

export const metadata: Metadata = { title: 'Editar locação' }

export default async function EditRentalPage({ params }: PageProps<'/locacoes/[id]/editar'>) {
  const profile = await requirePermission('rentals.manage')
  const { id } = await params
  const supabase = await createClient()
  const { data: rental } = await supabase.from('rentals').select('*').eq('id', id).maybeSingle()
  if (!rental) notFound()
  if (!isPreActive(rental.status)) redirect(`/locacoes/${id}`)
  const options = await getRentalOptions({ driverId: rental.driver_id, vehicleId: rental.vehicle_id, rentalId: rental.id })

  return (
    <>
      <PageHeader eyebrow="Editar locação" title={formatRentalNumber(rental.number)} />
      <RentalForm rentalId={rental.id} defaults={rentalToForm(rental)} options={options} canConcurrent={can(profile.role, 'rentals.concurrent')} today={todayISO()} />
    </>
  )
}
