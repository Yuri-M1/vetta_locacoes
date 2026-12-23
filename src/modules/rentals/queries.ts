import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { todayISO } from '@/lib/br/date'
import { normalizePlate } from '@/lib/br/vehicle'
import { OPEN_RENTAL_STATUSES } from '@/lib/rentals'
import { normalizeSearch } from '@/lib/search'

export const RENTAL_FILTERS = [
  { value: 'ativas', label: 'Ativas' },
  { value: 'pre', label: 'Pré-cadastro' },
  { value: 'suspensa', label: 'Suspensas' },
  { value: 'terminando', label: 'Terminando' },
  { value: 'encerrada', label: 'Encerradas' },
  { value: 'cancelada', label: 'Canceladas' },
] as const

export const PAGE_SIZE = 20

const LIST_COLUMNS =
  'id, number, status, start_date, expected_end_date, actual_end_date, billing_period, rent_amount, fee_amount, discount_amount, ' +
  'driver:drivers!inner(id, full_name, search_name), vehicle:vehicles!inner(id, plate, brand, model)'

export type RentalListItem = {
  id: string
  number: number
  status: 'pre_cadastro' | 'aguardando_contrato' | 'aguardando_assinatura' | 'contrato_assinado' | 'ativa' | 'suspensa' | 'encerrada' | 'cancelada'
  start_date: string
  expected_end_date: string
  actual_end_date: string | null
  billing_period: 'semanal' | 'mensal'
  rent_amount: number
  fee_amount: number
  discount_amount: number
  driver: { id: string; full_name: string }
  vehicle: { id: string; plate: string; brand: string; model: string }
}

export async function listRentals({ q, filter, page, alertDays }: { q?: string; filter?: string; page: number; alertDays: number }) {
  const supabase = await createClient()
  const today = todayISO()
  let query = supabase.from('rentals').select(LIST_COLUMNS, { count: 'exact' })

  const term = q?.trim()
  if (term) {
    const digits = term.replace(/\D/g, '')
    const plate = normalizePlate(term)
    if (/^(loc-?)?\d{1,7}$/i.test(term)) query = query.eq('number', Number(digits))
    else if (/^[A-Z0-9-\s]{3,8}$/i.test(term) && /\d/.test(term) && plate.length >= 3) query = query.like('vehicle.plate', `%${plate}%`)
    else query = query.ilike('driver.search_name', `%${normalizeSearch(term)}%`)
  }

  switch (filter) {
    case 'ativas':
      query = query.eq('status', 'ativa')
      break
    case 'pre':
      query = query.in('status', ['pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado'])
      break
    case 'suspensa':
    case 'encerrada':
    case 'cancelada':
      query = query.eq('status', filter)
      break
    case 'terminando': {
      const [y, m, d] = today.split('-').map(Number)
      const limit = new Date(Date.UTC(y, m - 1, d + alertDays)).toISOString().slice(0, 10)
      query = query.in('status', ['ativa', 'suspensa']).lte('expected_end_date', limit)
      break
    }
  }

  const from = (page - 1) * PAGE_SIZE
  const { data, count, error } = await query
    .order('start_date', { ascending: false })
    .order('number', { ascending: false })
    .range(from, from + PAGE_SIZE - 1)
  if (error) throw error
  return { rentals: (data ?? []) as unknown as RentalListItem[], total: count ?? 0, today }
}

/** Locações de um motorista ou veículo (abas de detalhe). */
export async function listRentalsFor(column: 'driver_id' | 'vehicle_id', value: string) {
  const supabase = await createClient()
  if (column === 'vehicle_id') {
    // Inclui locações em que o veículo foi usado antes de uma troca.
    const { data: segs } = await supabase.from('rental_vehicles').select('rental_id').eq('vehicle_id', value)
    const ids = [...new Set((segs ?? []).map((s) => s.rental_id))]
    const { data, error } = await supabase
      .from('rentals')
      .select(LIST_COLUMNS)
      .or(`vehicle_id.eq.${value}${ids.length ? `,id.in.(${ids.join(',')})` : ''}`)
      .order('start_date', { ascending: false })
    if (error) throw error
    return (data ?? []) as unknown as RentalListItem[]
  }
  const { data, error } = await supabase.from('rentals').select(LIST_COLUMNS).eq(column, value).order('start_date', { ascending: false })
  if (error) throw error
  return (data ?? []) as unknown as RentalListItem[]
}

/** Motoristas e veículos que podem entrar numa nova locação (ou na edição de uma existente). */
export async function getRentalOptions(current?: { driverId: string; vehicleId: string; rentalId: string }) {
  const supabase = await createClient()
  const [drivers, vehicles, open] = await Promise.all([
    supabase.from('drivers').select('id, full_name, cpf, status, cnh_expiry_date').is('deleted_at', null)
      .in('status', ['ativo', 'em_analise']).order('full_name'),
    supabase.from('vehicles').select('id, brand, model, plate, color, odometer_km, status').is('deleted_at', null)
      .eq('status', 'disponivel').order('brand').order('model'),
    supabase.from('rentals').select('id, driver_id, vehicle_id').in('status', [...OPEN_RENTAL_STATUSES]),
  ])
  for (const r of [drivers, vehicles, open]) if (r.error) throw r.error
  const others = (open.data ?? []).filter((r) => r.id !== current?.rentalId)
  const busyVehicles = new Set(others.map((r) => r.vehicle_id))
  const busyDrivers = new Set(others.map((r) => r.driver_id))
  let vehicleList = (vehicles.data ?? []).filter((v) => !busyVehicles.has(v.id))
  if (current && !vehicleList.some((v) => v.id === current.vehicleId)) {
    const { data } = await supabase.from('vehicles').select('id, brand, model, plate, color, odometer_km, status').eq('id', current.vehicleId).maybeSingle()
    if (data) vehicleList = [data, ...vehicleList]
  }
  let driverList = drivers.data ?? []
  if (current && !driverList.some((d) => d.id === current.driverId)) {
    const { data } = await supabase.from('drivers').select('id, full_name, cpf, status, cnh_expiry_date').eq('id', current.driverId).maybeSingle()
    if (data) driverList = [data, ...driverList]
  }
  return {
    drivers: driverList.map((d) => ({ ...d, busy: busyDrivers.has(d.id) })),
    vehicles: vehicleList,
  }
}

export async function getAvailableVehicles() {
  const supabase = await createClient()
  const [vehicles, open] = await Promise.all([
    supabase.from('vehicles').select('id, brand, model, plate, odometer_km').is('deleted_at', null).eq('status', 'disponivel').order('brand'),
    supabase.from('rentals').select('vehicle_id').in('status', [...OPEN_RENTAL_STATUSES]),
  ])
  const busy = new Set((open.data ?? []).map((r) => r.vehicle_id))
  return (vehicles.data ?? []).filter((v) => !busy.has(v.id))
}
