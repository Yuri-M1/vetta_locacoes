import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { simulationToInput } from '@/modules/simulations/form-values'
import { getSimulation } from '@/modules/simulations/queries'
import { SimulationForm } from '@/modules/simulations/simulation-form'
import { vehicleTypeOptions } from '@/modules/vehicle-types/queries'

export const metadata: Metadata = { title: 'Editar simulação' }

export default async function EditSimulationPage({ params }: PageProps<'/simulacoes/[id]/editar'>) {
  await requirePermission('simulations.manage')
  const { id } = await params
  const data = await getSimulation(id, 1)
  if (!data) notFound()
  const s = data.simulation
  const types = await vehicleTypeOptions(s.vehicle_type_id)
  return (
    <>
      <PageHeader eyebrow={`Simulação nº ${s.number}`} title="Editar simulação" description={`${s.vehicle_model} ${s.model_year} · ${s.app_category}`} />
      <SimulationForm simulationId={s.id} defaults={simulationToInput(s)} types={types} />
    </>
  )
}
