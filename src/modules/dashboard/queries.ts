import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { addDaysISO, expiryState, type ExpiryState } from '@/lib/br/cnh'
import { todayISO } from '@/lib/br/date'
import { formatPlate } from '@/lib/br/vehicle'
import { chartWindow, type Period } from '@/lib/periods'
import { getAlertDays } from '@/modules/drivers/queries'
import { getFinanceByVehicle, getFinanceSummary } from '@/modules/finance/queries'
import type { Database } from '@/types/database'

type VehicleStatus = Database['public']['Enums']['vehicle_status']
type Functions = Database['public']['Functions']

/** Filtros globais do dashboard (veículo e/ou motorista; vazio = toda a frota). */
export type DashboardFilters = { vehicleId?: string; driverId?: string }

export type ExpiryAlert = {
  key: string
  subject: string
  item: string
  date: string
  state: Exclude<ExpiryState, 'ok'>
  href: string
}

const VEHICLE_DOCS = [
  ['licensing_due_date', 'Licenciamento'],
  ['ipva_due_date', 'IPVA'],
  ['insurance_due_date', 'Seguro'],
] as const

export type RentalAlert = {
  id: string
  number: number
  driver: string
  vehicle: string
  expectedEnd: string
  overdue: boolean
}

export type OverdueAlert = {
  id: string
  rentalId: string
  driver: string
  vehicle: string
  dueDate: string
  balance: number
}

export type FleetVehicle = { id: string; label: string; plate: string; status: VehicleStatus }

const OVERDUE_LIMIT = 6

/** Opções dos filtros globais (veículos e motoristas não excluídos). */
export async function getDashboardFilterOptions() {
  const supabase = await createClient()
  const [vehicles, drivers] = await Promise.all([
    supabase.from('vehicles').select('id, plate, brand, model').is('deleted_at', null).order('plate'),
    supabase.from('drivers').select('id, full_name').is('deleted_at', null).order('full_name'),
  ])
  if (vehicles.error) throw vehicles.error
  if (drivers.error) throw drivers.error
  return {
    vehicles: (vehicles.data ?? []).map((v) => ({ value: v.id, label: `${formatPlate(v.plate)} · ${v.brand} ${v.model}` })),
    drivers: (drivers.data ?? []).map((d) => ({ value: d.id, label: d.full_name })),
  }
}

/**
 * Situação operacional: contadores da frota (sempre da frota inteira, "hoje") e alertas,
 * que respondem aos filtros de veículo e motorista.
 * - Filtro de veículo: documentos dele, locações/parcelas dele e CNH de quem o aluga hoje.
 * - Filtro de motorista: CNH dele, locações/parcelas dele e documentos dos veículos que ele aluga hoje.
 */
export async function getOperationalOverview(filters: DashboardFilters = {}) {
  const supabase = await createClient()
  const today = todayISO()
  const alertDays = await getAlertDays()
  const limit = addDaysISO(today, alertDays)
  const { vehicleId, driverId } = filters

  // Veículos e motoristas "relacionados" pelas locações em andamento (para cruzar os alertas).
  let relatedVehicles: string[] | null = vehicleId ? [vehicleId] : null
  let relatedDrivers: string[] | null = driverId ? [driverId] : null
  if (vehicleId || driverId) {
    let q = supabase.from('rentals').select('vehicle_id, driver_id').in('status', ['ativa', 'suspensa'])
    if (vehicleId) q = q.eq('vehicle_id', vehicleId)
    if (driverId) q = q.eq('driver_id', driverId)
    const { data, error } = await q
    if (error) throw error
    if (!vehicleId) relatedVehicles = (data ?? []).map((r) => r.vehicle_id)
    if (!driverId) relatedDrivers = (data ?? []).map((r) => r.driver_id)
  }

  let vehicleAlertsQ = supabase
    .from('vehicles')
    .select('id, brand, model, plate, licensing_due_date, ipva_due_date, insurance_due_date')
    .is('deleted_at', null)
    .neq('status', 'vendido')
    .or(VEHICLE_DOCS.map(([c]) => `${c}.lte.${limit}`).join(','))
  if (relatedVehicles) vehicleAlertsQ = vehicleAlertsQ.in('id', relatedVehicles)

  let cnhQ = supabase
    .from('drivers')
    .select('id, full_name, cnh_expiry_date')
    .is('deleted_at', null)
    .in('status', ['ativo', 'em_analise'])
    .lte('cnh_expiry_date', limit)
  if (relatedDrivers) cnhQ = cnhQ.in('id', relatedDrivers)

  let endingQ = supabase
    .from('rentals')
    .select('id, number, expected_end_date, driver:drivers(full_name), vehicle:vehicles(plate, brand, model)')
    .in('status', ['ativa', 'suspensa'])
    .lte('expected_end_date', limit)
    .order('expected_end_date')
  if (vehicleId) endingQ = endingQ.eq('vehicle_id', vehicleId)
  if (driverId) endingQ = endingQ.eq('driver_id', driverId)

  let overdueQ = supabase
    .from('receivables')
    .select('id, rental_id, due_date, balance_amount, driver:drivers!inner(full_name), vehicle:vehicles!inner(plate, brand, model)', { count: 'exact' })
    .in('status', ['em_aberto', 'parcialmente_pago'])
    .lt('due_date', today)
    .order('due_date')
    .limit(OVERDUE_LIMIT)
  if (vehicleId) overdueQ = overdueQ.eq('vehicle_id', vehicleId)
  if (driverId) overdueQ = overdueQ.eq('driver_id', driverId)

  let overdueSumQ = supabase.from('receivables').select('balance_amount').in('status', ['em_aberto', 'parcialmente_pago']).lt('due_date', today)
  if (vehicleId) overdueSumQ = overdueSumQ.eq('vehicle_id', vehicleId)
  if (driverId) overdueSumQ = overdueSumQ.eq('driver_id', driverId)

  const head = { count: 'exact' as const, head: true }
  const [vehicles, drivers, vehicleAlerts, cnhAlerts, ending, preActive, running, overdue, overdueSum, contractsPending] = await Promise.all([
    supabase.from('vehicles').select('id, plate, brand, model, status').is('deleted_at', null).neq('status', 'vendido').order('plate'),
    supabase.from('drivers').select('status').is('deleted_at', null),
    vehicleAlertsQ,
    cnhQ,
    endingQ,
    supabase.from('rentals').select('id', head).in('status', ['pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado']),
    supabase.from('rentals').select('id', head).in('status', ['ativa', 'suspensa']),
    overdueQ,
    overdueSumQ,
    supabase.from('contracts').select('id', head).in('status', ['gerado', 'enviado_whatsapp', 'aguardando_assinatura']).not('current_version_id', 'is', null),
  ])
  for (const r of [vehicles, drivers, vehicleAlerts, cnhAlerts, ending, preActive, running, overdue, overdueSum, contractsPending]) if (r.error) throw r.error

  const fleet: Record<Exclude<VehicleStatus, 'vendido'>, number> = { disponivel: 0, locado: 0, em_manutencao: 0, indisponivel: 0 }
  const fleetVehicles: FleetVehicle[] = []
  for (const v of vehicles.data ?? []) {
    fleet[v.status as keyof typeof fleet]++
    fleetVehicles.push({ id: v.id, label: `${v.brand} ${v.model}`, plate: formatPlate(v.plate), status: v.status })
  }
  const fleetTotal = vehicles.data?.length ?? 0
  const inFleetFilter = (v: FleetVehicle) => !vehicleId || v.id === vehicleId

  const driverCounts = { ativo: 0, em_analise: 0, bloqueado: 0, inativo: 0 }
  for (const d of drivers.data ?? []) driverCounts[d.status]++

  const alerts: ExpiryAlert[] = []
  for (const v of vehicleAlerts.data ?? []) {
    for (const [column, item] of VEHICLE_DOCS) {
      const date = v[column]
      const state = expiryState(date, today, alertDays)
      if (date && state && state !== 'ok') {
        alerts.push({ key: `${v.id}-${column}`, subject: `${v.brand} ${v.model} · ${formatPlate(v.plate)}`, item, date, state, href: `/veiculos/${v.id}` })
      }
    }
  }
  for (const d of cnhAlerts.data ?? []) {
    const state = expiryState(d.cnh_expiry_date, today, alertDays)
    if (state && state !== 'ok') {
      alerts.push({ key: `${d.id}-cnh`, subject: d.full_name, item: 'CNH', date: d.cnh_expiry_date, state, href: `/motoristas/${d.id}` })
    }
  }
  alerts.sort((a, b) => a.date.localeCompare(b.date))

  const rentalAlerts: RentalAlert[] = (ending.data ?? []).map((r) => ({
    id: r.id,
    number: r.number,
    driver: r.driver?.full_name ?? '',
    vehicle: r.vehicle ? `${r.vehicle.brand} ${r.vehicle.model} · ${formatPlate(r.vehicle.plate)}` : '',
    expectedEnd: r.expected_end_date,
    overdue: r.expected_end_date < today,
  }))

  const overdueAlerts: OverdueAlert[] = (overdue.data ?? []).map((r) => ({
    id: r.id,
    rentalId: r.rental_id,
    driver: r.driver.full_name,
    vehicle: `${r.vehicle.brand} ${r.vehicle.model} · ${formatPlate(r.vehicle.plate)}`,
    dueDate: r.due_date,
    balance: Number(r.balance_amount),
  }))
  const overdueTotal = (overdueSum.data ?? []).reduce((acc, r) => acc + Number(r.balance_amount), 0)

  return {
    today,
    alertDays,
    fleet,
    fleetTotal,
    drivers: driverCounts,
    alerts,
    rentalAlerts,
    overdue: { items: overdueAlerts, count: overdue.count ?? 0, total: Math.round(overdueTotal * 100) / 100 },
    inMaintenance: fleetVehicles.filter((v) => (v.status === 'em_manutencao' || v.status === 'indisponivel') && inFleetFilter(v)),
    available: fleetVehicles.filter((v) => v.status === 'disponivel' && inFleetFilter(v)),
    rentals: { running: running.count ?? 0, preActive: preActive.count ?? 0 },
    contractsPending: contractsPending.count ?? 0,
  }
}

export type MonthlyPoint = Functions['finance_monthly']['Returns'][number]
export type ExpenseSlice = Functions['expense_distribution']['Returns'][number]

/** Indicadores financeiros do dashboard — todos calculados no banco (competência × caixa). */
export async function getDashboardFinance(period: Period, filters: DashboardFilters) {
  const supabase = await createClient()
  const win = chartWindow(period)
  const args = { p_vehicle: filters.vehicleId ?? undefined, p_driver: filters.driverId ?? undefined }
  const [summary, monthly, vehicles, distribution] = await Promise.all([
    getFinanceSummary(period, filters),
    supabase.rpc('finance_monthly', { p_from: win.from, p_to: win.to, ...args }),
    getFinanceByVehicle(period, filters),
    supabase.rpc('expense_distribution', { p_from: period.from, p_to: period.to, ...args }),
  ])
  if (monthly.error) throw monthly.error
  if (distribution.error) throw distribution.error
  return { summary, window: win, monthly: monthly.data ?? [], vehicles, distribution: distribution.data ?? [] }
}
