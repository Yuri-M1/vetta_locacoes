import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { normalizePlate } from '@/lib/br/vehicle'
import type { MaintenanceAlertState } from '@/lib/labels'
import type { Period } from '@/lib/periods'
import type { Database } from '@/types/database'

type Enums = Database['public']['Enums']
export const PAGE_SIZE = 20

export const MAINTENANCE_FILTERS = [
  { value: 'preventiva', label: 'Preventivas' },
  { value: 'corretiva', label: 'Corretivas' },
  { value: 'a_pagar', label: 'A pagar' },
  { value: 'canceladas', label: 'Canceladas' },
] as const

export type MaintenanceListItem = {
  id: string
  number: number
  kind: Enums['maintenance_kind']
  description: string
  service_date: string
  odometer_km: number | null
  supplier: string | null
  total_amount: number
  payment_status: Enums['payable_status']
  vehicle: { id: string; plate: string; brand: string; model: string }
  category: { id: string; name: string }
}

export async function listMaintenance({ q, filter, page, period, vehicleId, categoryId }: {
  q?: string; filter?: string; page: number; period: Period | null; vehicleId?: string; categoryId?: string
}) {
  const supabase = await createClient()
  let query = supabase
    .from('maintenance_records')
    .select(
      'id, number, kind, description, service_date, odometer_km, supplier, total_amount, payment_status, ' +
        'vehicle:vehicles!inner(id, plate, brand, model), category:maintenance_categories!inner(id, name)',
      { count: 'exact' },
    )
  if (period) query = query.gte('service_date', period.from).lte('service_date', period.to)
  if (vehicleId) query = query.eq('vehicle_id', vehicleId)
  if (categoryId) query = query.eq('category_id', categoryId)
  switch (filter) {
    case 'preventiva':
    case 'corretiva':
      query = query.eq('kind', filter).neq('payment_status', 'cancelado')
      break
    case 'a_pagar':
      query = query.eq('payment_status', 'pendente')
      break
    case 'canceladas':
      query = query.eq('payment_status', 'cancelado')
      break
    default:
      query = query.neq('payment_status', 'cancelado')
  }
  const term = q?.trim()
  if (term) {
    const plate = normalizePlate(term)
    if (/^[A-Z0-9-\s]{3,8}$/i.test(term) && /\d/.test(term) && plate.length >= 3) query = query.like('vehicle.plate', `%${plate}%`)
    else {
      const safe = term.replace(/[%_,()]/g, ' ')
      query = query.or(`description.ilike.%${safe}%,supplier.ilike.%${safe}%`)
    }
  }
  const from = (page - 1) * PAGE_SIZE
  const { data, count, error } = await query
    .order('service_date', { ascending: false })
    .order('number', { ascending: false })
    .range(from, from + PAGE_SIZE - 1)
  if (error) throw error
  return { items: (data ?? []) as unknown as MaintenanceListItem[], total: count ?? 0 }
}

/** Custos por categoria no período (calculado no banco). */
export async function getMaintenanceByCategory(period: { from: string; to: string }, vehicleId?: string) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('maintenance_by_category', { p_from: period.from, p_to: period.to, p_vehicle: vehicleId ?? undefined })
  if (error) throw error
  return data ?? []
}

export async function getMaintenance(id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('maintenance_records')
    .select(
      '*, vehicle:vehicles(id, plate, brand, model, odometer_km), category:maintenance_categories(id, name, kind), rental:rentals(id, number), ' +
        'author:profiles!maintenance_records_created_by_fkey(full_name)',
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  type Row = Database['public']['Tables']['maintenance_records']['Row'] & {
    vehicle: { id: string; plate: string; brand: string; model: string; odometer_km: number }
    category: { id: string; name: string; kind: Enums['maintenance_kind'] }
    rental: { id: string; number: number } | null
    author: { full_name: string } | null
  }
  return data as unknown as Row | null
}

/** Opções do formulário: veículos, categorias ativas (mais a atual) e locações de cada veículo. */
export async function getMaintenanceOptions(currentCategoryId?: string) {
  const supabase = await createClient()
  const [vehicles, categories, segments] = await Promise.all([
    supabase.from('vehicles').select('id, plate, brand, model, odometer_km').is('deleted_at', null).order('brand').order('model'),
    supabase.from('maintenance_categories').select('id, name, kind, active').order('name'),
    supabase
      .from('rental_vehicles')
      .select('vehicle_id, start_date, end_date, rental:rentals!inner(id, number, status, driver:drivers(full_name))')
      .order('start_date', { ascending: false }),
  ])
  for (const r of [vehicles, categories, segments]) if (r.error) throw r.error
  type Seg = { vehicle_id: string; start_date: string; end_date: string | null; rental: { id: string; number: number; status: string; driver: { full_name: string } | null } }
  const rentalsByVehicle: Record<string, { id: string; label: string; start: string; end: string | null }[]> = {}
  for (const s of (segments.data ?? []) as unknown as Seg[]) {
    const list = (rentalsByVehicle[s.vehicle_id] ??= [])
    if (!list.some((r) => r.id === s.rental.id)) {
      list.push({ id: s.rental.id, label: `LOC-${String(s.rental.number).padStart(6, '0')} · ${s.rental.driver?.full_name ?? ''}`, start: s.start_date, end: s.end_date })
    }
  }
  return {
    vehicles: vehicles.data ?? [],
    categories: (categories.data ?? []).filter((c) => c.active || c.id === currentCategoryId),
    rentalsByVehicle,
  }
}

export type MaintenanceAlert = {
  vehicle_id: string
  category_id: string
  category_name: string
  interval_km: number | null
  interval_months: number | null
  last_date: string | null
  last_km: number | null
  next_date: string | null
  next_km: number | null
  odometer_km: number
  state: MaintenanceAlertState
  planned_id: string | null
  planned_date: string | null
  vehicle?: { plate: string; brand: string; model: string }
}

/** Alertas de manutenção preventiva (calculados no banco). */
export async function getMaintenanceAlerts(vehicleId?: string, states: MaintenanceAlertState[] = ['vencida', 'proxima']) {
  const supabase = await createClient()
  const [{ data, error }, vehicles] = await Promise.all([
    supabase.rpc('maintenance_alerts', { p_vehicle: vehicleId ?? undefined }),
    vehicleId ? Promise.resolve({ data: [] as { id: string; plate: string; brand: string; model: string }[] }) : supabase.from('vehicles').select('id, plate, brand, model').is('deleted_at', null),
  ])
  if (error) throw error
  const byId = new Map((vehicles.data ?? []).map((v) => [v.id, v]))
  const order: Record<MaintenanceAlertState, number> = { vencida: 0, proxima: 1, sem_registro: 2, ok: 3 }
  return ((data ?? []) as MaintenanceAlert[])
    .filter((a) => states.includes(a.state))
    .map((a) => ({ ...a, vehicle: byId.get(a.vehicle_id) }))
    .sort((a, b) => order[a.state] - order[b.state] || (a.vehicle?.plate ?? '').localeCompare(b.vehicle?.plate ?? '') || a.category_name.localeCompare(b.category_name))
}

// --- Manutenções previstas -----------------------------------------------------------

export type PlannedMaintenance = Database['public']['Tables']['planned_maintenances']['Row'] & {
  vehicle: { id: string; plate: string; brand: string; model: string }
  category: { id: string; name: string }
}

/** Manutenções previstas em aberto (mais próximas primeiro). */
export async function listPlannedMaintenance({ vehicleId, until, limit = 50 }: { vehicleId?: string; until?: string; limit?: number } = {}) {
  const supabase = await createClient()
  let query = supabase
    .from('planned_maintenances')
    .select('*, vehicle:vehicles!inner(id, plate, brand, model), category:maintenance_categories!inner(id, name)', { count: 'exact' })
    .eq('status', 'prevista')
  if (vehicleId) query = query.eq('vehicle_id', vehicleId)
  if (until) query = query.lte('planned_date', until)
  const { data, count, error } = await query.order('planned_date').order('number').limit(limit)
  if (error) throw error
  return { items: (data ?? []) as unknown as PlannedMaintenance[], total: count ?? 0 }
}

export async function getPlannedMaintenance(id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('planned_maintenances')
    .select(
      '*, vehicle:vehicles(id, plate, brand, model, odometer_km), category:maintenance_categories(id, name, kind, active), ' +
        'author:profiles!planned_maintenances_created_by_fkey(full_name), ' +
        'records:maintenance_records!maintenance_records_planned_maintenance_id_fkey(id, number, service_date, total_amount, payment_status)',
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  type Row = Database['public']['Tables']['planned_maintenances']['Row'] & {
    vehicle: { id: string; plate: string; brand: string; model: string; odometer_km: number }
    category: { id: string; name: string; kind: Enums['maintenance_kind']; active: boolean }
    author: { full_name: string } | null
    records: { id: string; number: number; service_date: string; total_amount: number; payment_status: Enums['payable_status'] }[]
  }
  return data as unknown as Row | null
}
