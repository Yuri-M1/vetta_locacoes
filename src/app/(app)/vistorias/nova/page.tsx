import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { NewInspectionForm } from '@/components/inspections/inspection-actions'
import { formatPlate } from '@/lib/br/vehicle'
import { RENTAL_STATUS } from '@/lib/labels'
import { formatRentalNumber } from '@/lib/rentals'
import { firstParam } from '@/lib/search'
import type { InspectionKind } from '@/modules/inspections/config'
import { listInspectableRentals } from '@/modules/inspections/queries'

export const metadata: Metadata = { title: 'Nova vistoria' }

const DELIVERY_STATUSES = ['pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado', 'ativa', 'suspensa']
const RETURN_STATUSES = ['ativa', 'suspensa', 'encerrada']

export default async function NewInspectionPage({ searchParams }: PageProps<'/vistorias/nova'>) {
  await requirePermission('rentals.manage')
  const sp = await searchParams
  const rentals = await listInspectableRentals()
  const supabase = await createClient()
  // Vistorias ativas (não canceladas) já existentes, para não oferecer tipo repetido.
  const { data: existing } = rentals.length
    ? await supabase.from('inspections').select('rental_id, vehicle_id, kind').neq('status', 'cancelada').in('rental_id', rentals.map((r) => r.id))
    : { data: [] }
  const taken = new Set((existing ?? []).map((e) => `${e.rental_id}:${e.vehicle_id}:${e.kind}`))

  const options = rentals
    .map((r) => {
      const kinds: InspectionKind[] = []
      if (DELIVERY_STATUSES.includes(r.status) && !taken.has(`${r.id}:${r.vehicle_id}:entrega`)) kinds.push('entrega')
      if (RETURN_STATUSES.includes(r.status) && !taken.has(`${r.id}:${r.vehicle_id}:devolucao`)) kinds.push('devolucao')
      return {
        id: r.id,
        label: `${formatRentalNumber(r.number)} · ${r.driver.full_name} · ${formatPlate(r.vehicle.plate)} (${RENTAL_STATUS[r.status].label})`,
        kinds,
      }
    })
    .filter((o) => o.kinds.length > 0)

  return (
    <>
      <PageHeader eyebrow="Vistorias" title="Nova vistoria" description="Entrega: antes de o motorista sair com o veículo. Devolução: ao receber o veículo de volta." />
      <div className="max-w-xl">
        {options.length === 0
          ? <p className="text-sm text-muted-foreground">Nenhuma locação aguardando vistoria. Cadastre uma locação ou cancele uma vistoria existente para refazê-la.</p>
          : <NewInspectionForm rentals={options} initialRental={firstParam(sp.locacao)} />}
      </div>
    </>
  )
}
