import type { Database } from '@/types/database'
import type { SimulationCostFrequency } from '@/lib/labels'

export type Simulation = Database['public']['Tables']['rental_simulations']['Row']

export type SimulationCostLine = {
  label: string
  frequency: SimulationCostFrequency
  /** Valor informado (R$ ou % do aluguel). */
  amount: number
  monthly: number
  annual: number
}

type ResultRow = Database['public']['Views']['rental_simulation_results']['Row']

/** Resultado do cálculo oficial (private.rental_simulation_metrics). */
export type SimulationMetrics = {
  [K in Exclude<keyof ResultRow, 'id' | 'costs' | 'payback_months'>]: number | null
} & {
  costs: SimulationCostLine[]
  payback_months: number | null
}

export type SimulationOtherCost = { label: string; amount: number; frequency: SimulationCostFrequency }

export type ProjectionPoint = {
  month: number
  /** Lucro acumulado do veículo. */
  vehicle: number
  /** Rendimento acumulado da aplicação (só os juros). */
  benchmark: number
  investment: number
  /** Valor do veículo depreciado no mês. */
  vehicle_value: number
  /** Lucro acumulado + valor do veículo. */
  rental_wealth: number
  /** Valor de compra com juros compostos. */
  benchmark_wealth: number
}
