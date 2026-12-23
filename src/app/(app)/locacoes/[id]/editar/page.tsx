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
  // Em andamento (ativa ou suspensa): só administrador e gerente; encerrada ou cancelada não muda.
  const active = rental.status === 'ativa' || rental.status === 'suspensa'
  if (!isPreActive(rental.status) && !active) redirect(`/locacoes/${id}`)
  if (active && !can(profile.role, 'rentals.amend')) redirect('/sem-permissao')
  const options = await getRentalOptions({ driverId: rental.driver_id, vehicleId: rental.vehicle_id, rentalId: rental.id })

  return (
    <>
      <PageHeader eyebrow="Editar locação" title={formatRentalNumber(rental.number)} />
      {active && (
        <p role="note" className="mb-4 rounded-lg bg-warning/10 p-3 text-sm text-warning ring-1 ring-warning/30">
          Esta locação já está em andamento. Parcelas pagas não mudam; as em aberto sem pagamento são refeitas com as novas
          condições (a prévia mostra o efeito antes de salvar). O contrato assinado não muda: formalize as novas condições com o
          motorista (aditivo contratual).
        </p>
      )}
      <RentalForm rentalId={rental.id} defaults={rentalToForm(rental)} options={options} canConcurrent={can(profile.role, 'rentals.concurrent')}
        today={todayISO()} active={active} />
    </>
  )
}
