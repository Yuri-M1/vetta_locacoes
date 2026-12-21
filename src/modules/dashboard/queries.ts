import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { addDaysISO, expiryState, type ExpiryState } from '@/lib/br/cnh'
import { todayISO } from '@/lib/br/date'
import { formatPlate } from '@/lib/br/vehicle'
import { getAlertDays } from '@/modules/drivers/queries'
import type { Database } from '@/types/database'

type VehicleStatus = Database['public']['Enums']['vehicle_status']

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

export async function getOperationalOverview() {
  const supabase = await createClient()
  const today = todayISO()
  const alertDays = await getAlertDays()
  const limit = addDaysISO(today, alertDays)

  const [vehicles, drivers, vehicleAlerts, cnhAlerts, ending, preActive, running, overdueRec] = await Promise.all([
    supabase.from('vehicles').select('status').is('deleted_at', null).neq('status', 'vendido'),
    supabase.from('drivers').select('status').is('deleted_at', null),
    supabase
      .from('vehicles')
      .select('id, brand, model, plate, licensing_due_date, ipva_due_date, insurance_due_date')
      .is('deleted_at', null)
      .neq('status', 'vendido')
      .or(VEHICLE_DOCS.map(([c]) => `${c}.lte.${limit}`).join(',')),
    supabase
      .from('drivers')
      .select('id, full_name, cnh_expiry_date')
      .is('deleted_at', null)
      .in('status', ['ativo', 'em_analise'])
      .lte('cnh_expiry_date', limit),
    supabase
      .from('rentals')
      .select('id, number, expected_end_date, driver:drivers(full_name), vehicle:vehicles(plate, brand, model)')
      .in('status', ['ativa', 'suspensa'])
      .lte('expected_end_date', limit)
      .order('expected_end_date'),
    supabase.from('rentals').select('id', { count: 'exact', head: true }).in('status', ['pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado']),
    supabase.from('rentals').select('id', { count: 'exact', head: true }).in('status', ['ativa', 'suspensa']),
    supabase.from('receivables').select('id', { count: 'exact', head: true }).in('status', ['em_aberto', 'parcialmente_pago']).lt('due_date', today),
  ])
  for (const r of [vehicles, drivers, vehicleAlerts, cnhAlerts, ending, preActive, running, overdueRec]) if (r.error) throw r.error

  const fleet: Record<Exclude<VehicleStatus, 'vendido'>, number> = { disponivel: 0, locado: 0, em_manutencao: 0, indisponivel: 0 }
  for (const v of vehicles.data ?? []) fleet[v.status as keyof typeof fleet]++
  const fleetTotal = vehicles.data?.length ?? 0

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
  const rentals = { running: running.count ?? 0, preActive: preActive.count ?? 0, overdueInstallments: overdueRec.count ?? 0 }

  return { today, alertDays, fleet, fleetTotal, drivers: driverCounts, alerts, rentalAlerts, rentals }
}
