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

export type ProjectionPoint = { month: number; vehicle: number; benchmark: number; investment: number }
