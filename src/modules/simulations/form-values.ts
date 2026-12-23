import { toMoneyInput } from '@/lib/br/money'
import { EMPTY_SIMULATION, type SimulationInput } from '@/schemas/simulations'
import { toDecimalInput } from './format'
import type { Simulation, SimulationOtherCost } from './types'

/** Valores do formulário a partir de uma simulação salva (edição ou cópia). */
export function simulationToInput(s: Simulation & { costs: SimulationOtherCost[] }, copy = false): SimulationInput {
  return {
    ...EMPTY_SIMULATION,
    vehicle_type_id: s.vehicle_type_id,
    vehicle_model: s.vehicle_model,
    model_year: String(s.model_year),
    app_category: s.app_category,
    fipe_value: toMoneyInput(s.fipe_value),
    fipe_code: s.fipe_code ?? '',
    fipe_reference: s.fipe_reference ?? '',
    purchase_price: toMoneyInput(s.purchase_price),
    ipva_annual: toMoneyInput(s.ipva_annual),
    licensing_annual: toMoneyInput(s.licensing_annual),
    insurance_annual: toMoneyInput(s.insurance_annual),
    tracker_annual: toMoneyInput(s.tracker_annual),
    oil_annual: toMoneyInput(s.oil_annual),
    suspension_annual: toMoneyInput(s.suspension_annual),
    tires_annual: toMoneyInput(s.tires_annual),
    other_costs: s.costs.map((c) => ({
      label: c.label,
      frequency: c.frequency,
      amount: c.frequency === 'percentual' ? toDecimalInput(c.amount) : toMoneyInput(c.amount),
    })),
    weekly_rent: toMoneyInput(s.weekly_rent),
    idle_days_month: toDecimalInput(s.idle_days_month),
    benchmark_rate: toDecimalInput(s.benchmark_rate, 2),
    depreciation_annual_pct: toDecimalInput(s.depreciation_annual_pct, 2),
    notes: copy ? '' : (s.notes ?? ''),
  }
}
