import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { PageHeader } from '@/components/layout/page-header'
import { todayISO } from '@/lib/br/date'
import { firstParam } from '@/lib/search'
import { createClient } from '@/lib/supabase/server'
import { emptyRental } from '@/modules/rentals/form-values'
import { getRentalOptions } from '@/modules/rentals/queries'
import { RentalForm } from '@/modules/rentals/rental-form'

export const metadata: Metadata = { title: 'Nova locação' }

export default async function NewRentalPage({ searchParams }: PageProps<'/locacoes/nova'>) {
  const profile = await requirePermission('rentals.manage')
  const sp = await searchParams
  const today = todayISO()
  const supabase = await createClient()
  const [options, { data: company }] = await Promise.all([
    getRentalOptions(),
    supabase.from('company_settings').select('late_fee_percent, monthly_interest_percent').eq('id', 1).maybeSingle(),
  ])
  const driverId = firstParam(sp.motorista)
  const vehicleId = firstParam(sp.veiculo)
  const defaults = emptyRental(today, {
    driverId: options.drivers.some((d) => d.id === driverId) ? driverId : undefined,
    vehicleId: options.vehicles.some((v) => v.id === vehicleId) ? vehicleId : undefined,
    // Padrões de Configurações > Empresa; ficam gravados na locação e podem ser alterados aqui.
    lateFine: company ? Number(company.late_fee_percent) : null,
    lateInterest: company ? Number(company.monthly_interest_percent) : null,
  })

  return (
    <>
      <PageHeader eyebrow="Locações" title="Nova locação" description="Começa como pré-cadastro. As parcelas são geradas quando a locação é ativada (entrega do veículo)." />
      <RentalForm defaults={defaults} options={options} canConcurrent={can(profile.role, 'rentals.concurrent')} today={today} />
    </>
  )
}
