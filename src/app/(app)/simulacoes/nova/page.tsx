import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { EMPTY_SIMULATION } from '@/schemas/simulations'
import { simulationToInput } from '@/modules/simulations/form-values'
import { getSimulation } from '@/modules/simulations/queries'
import { SimulationForm } from '@/modules/simulations/simulation-form'
import { vehicleTypeOptions } from '@/modules/vehicle-types/queries'

export const metadata: Metadata = { title: 'Nova simulação de locação' }

export default async function NewSimulationPage({ searchParams }: PageProps<'/simulacoes/nova'>) {
  await requirePermission('simulations.manage')
  const { de } = await searchParams
  const source = typeof de === 'string' ? await getSimulation(de, 1) : null
  const types = await vehicleTypeOptions(source?.simulation.vehicle_type_id)
  return (
    <>
      <PageHeader eyebrow="Simulações" title={source ? 'Nova simulação (cópia)' : 'Nova simulação de locação'}
        description={source
          ? `Cópia da simulação nº ${source.simulation.number}. Altere o que quiser comparar e salve como uma nova simulação.`
          : 'Informe o veículo, as despesas e o aluguel. O lucro, a rentabilidade e o payback aparecem enquanto você preenche.'} />
      <SimulationForm types={types} defaults={source ? simulationToInput(source.simulation, true) : { ...EMPTY_SIMULATION, vehicle_type_id: types[0]?.id ?? '' }} />
    </>
  )
}
