import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { VehicleBaseKind } from '@/lib/labels'
import type { Database } from '@/types/database'
import { defaultHorizon } from './format'
import type { ProjectionPoint, Simulation, SimulationMetrics, SimulationOtherCost } from './types'

type TypeRef = { vehicle_types: { name: string; base_kind: VehicleBaseKind } | null }
export type SimulationWithMetrics = Simulation & TypeRef & { metrics: SimulationMetrics | null; costs: SimulationOtherCost[] }
export type SimulationTypeSummary = Database['public']['Views']['rental_simulation_type_summary']['Row']

export const SIMULATION_ORDERS = {
  rentabilidade: 'Maior rentabilidade',
  payback: 'Menor payback',
  lucro: 'Maior lucro mensal',
  recentes: 'Mais recentes',
} as const
export type SimulationOrder = keyof typeof SIMULATION_ORDERS

function otherCosts(value: unknown): SimulationOtherCost[] {
  return Array.isArray(value) ? (value as SimulationOtherCost[]) : []
}

function sortSimulations(list: SimulationWithMetrics[], order: SimulationOrder) {
  const desc = (a: number | null | undefined, b: number | null | undefined) => (b ?? -Infinity) - (a ?? -Infinity)
  const sorted = [...list]
  if (order === 'recentes') sorted.sort((a, b) => b.created_at.localeCompare(a.created_at))
  else if (order === 'lucro') sorted.sort((a, b) => desc(a.metrics?.profit_month, b.metrics?.profit_month))
  else if (order === 'payback') sorted.sort((a, b) => (a.metrics?.payback_months ?? Infinity) - (b.metrics?.payback_months ?? Infinity))
  else sorted.sort((a, b) => desc(a.metrics?.roi_month_pct, b.metrics?.roi_month_pct))
  return sorted
}

/** Simulações com o resultado calculado no banco, na ordem pedida. */
export async function listSimulations(order: SimulationOrder = 'rentabilidade', typeId?: string): Promise<SimulationWithMetrics[]> {
  const supabase = await createClient()
  let rowsQuery = supabase.from('rental_simulations').select('*, vehicle_types(name, base_kind)').order('created_at', { ascending: false }).limit(200)
  if (typeId && /^[0-9a-f-]{36}$/i.test(typeId)) rowsQuery = rowsQuery.eq('vehicle_type_id', typeId)
  const [{ data: rows, error }, { data: results, error: resultsError }] = await Promise.all([
    rowsQuery,
    supabase.from('rental_simulation_results').select('*').limit(200),
  ])
  if (error) throw error
  if (resultsError) throw resultsError
  const byId = new Map((results ?? []).map((r) => [r.id, r as unknown as SimulationMetrics]))
  return sortSimulations((rows ?? []).map((s) => ({ ...s, metrics: byId.get(s.id) ?? null, costs: otherCosts(s.other_costs) })), order)
}

/** Médias por tipo de veículo (calculadas no banco a partir dos resultados oficiais). */
export async function getSimulationTypeSummary(): Promise<SimulationTypeSummary[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('rental_simulation_type_summary').select('*').order('avg_roi_month_pct', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function getSimulation(id: string, months?: number) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const supabase = await createClient()
  const [{ data: row }, { data: result }] = await Promise.all([
    supabase.from('rental_simulations').select('*, vehicle_types(name, base_kind), author:profiles!rental_simulations_created_by_fkey(full_name)').eq('id', id).maybeSingle(),
    supabase.from('rental_simulation_results').select('*').eq('id', id).maybeSingle(),
  ])
  if (!row) return null
  const metrics = (result as unknown as SimulationMetrics | null) ?? null
  // Horizonte dos gráficos: um ano depois do payback e do mês em que a aplicação passa a locação (2 a 10 anos).
  const horizon = months ?? defaultHorizon(metrics?.payback_months ?? null, metrics?.wealth_overtake_month ?? null)
  const { data: projection } = await supabase.rpc('rental_simulation_projection', { p_id: id, p_months: horizon })
  return {
    simulation: { ...row, costs: otherCosts(row.other_costs) },
    metrics,
    projection: (projection ?? []) as ProjectionPoint[],
    horizon,
  }
}
