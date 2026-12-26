import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { todayISO } from '@/lib/br/date'
import { normalizePlate } from '@/lib/br/vehicle'
import { addDays, type Period } from '@/lib/periods'
import { normalizeSearch } from '@/lib/search'
import type { Database } from '@/types/database'

type Enums = Database['public']['Enums']
export const PAGE_SIZE = 20
// IDs vindos da URL: um valor que não é UUID vira "não encontrado" (e não erro do banco).
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

// --- Resumo (calculado no banco) ---------------------------------------------------

export type FinanceSummary = {
  from: string
  to: string
  competence: {
    rent: number; km_excess: number; surcharges: number; discounts: number; revenue: number
    maintenance: number; maintenance_preventive: number; maintenance_corrective: number; expenses: number
    rental_result: number; result: number
  }
  cash: { received: number; maintenance_paid: number; expenses_paid: number; result: number }
  receivables: { open: number; overdue: number; overdue_count: number; due_to_date: number; default_rate: number }
  deposits: { received: number; retained: number; refunded: number }
}

export async function getFinanceSummary(period: { from: string; to: string }, filters: { vehicleId?: string; driverId?: string; rentalId?: string } = {}) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('finance_summary', {
    p_from: period.from, p_to: period.to,
    p_vehicle: filters.vehicleId ?? undefined, p_driver: filters.driverId ?? undefined, p_rental: filters.rentalId ?? undefined,
  })
  if (error) throw error
  return data as unknown as FinanceSummary
}

export type VehicleResult = Database['public']['Functions']['finance_by_vehicle']['Returns'][number]

export async function getFinanceByVehicle(period: { from: string; to: string }, filters: { vehicleId?: string; driverId?: string } = {}) {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('finance_by_vehicle', {
    p_from: period.from, p_to: period.to, p_vehicle: filters.vehicleId ?? undefined, p_driver: filters.driverId ?? undefined,
  })
  if (error) throw error
  return data ?? []
}

// --- Contas a receber --------------------------------------------------------------

export const RECEIVABLE_FILTERS = [
  { value: 'vencidas', label: 'Vencidas' },
  { value: 'a_vencer', label: 'A vencer (7 dias)' },
  { value: 'abertas', label: 'Em aberto' },
  { value: 'pagas', label: 'Pagas' },
  { value: 'canceladas', label: 'Canceladas' },
] as const

const RECEIVABLE_COLUMNS =
  'id, kind, installment_number, due_date, period_start, period_end, days, period_days, original_amount, surcharge_amount, extra_discount, ' +
  'updated_amount, amount_paid, balance_amount, status, paid_at, ' +
  'rental:rentals!inner(id, number), driver:drivers!inner(id, full_name, search_name), vehicle:vehicles!inner(id, plate, brand, model)'

export type ReceivableListItem = {
  id: string
  kind: Enums['receivable_kind']
  installment_number: number
  due_date: string
  period_start: string | null
  period_end: string | null
  days: number
  period_days: number
  original_amount: number
  surcharge_amount: number
  extra_discount: number
  updated_amount: number
  amount_paid: number
  balance_amount: number
  status: Enums['receivable_status']
  paid_at: string | null
  rental: { id: string; number: number }
  driver: { id: string; full_name: string }
  vehicle: { id: string; plate: string; brand: string; model: string }
}

export async function listReceivables({ q, filter, page, driverId, vehicleId }: {
  q?: string; filter?: string; page: number; driverId?: string; vehicleId?: string
}) {
  const supabase = await createClient()
  const today = todayISO()
  let query = supabase.from('receivables').select(RECEIVABLE_COLUMNS, { count: 'exact' })
  if (driverId) query = query.eq('driver_id', driverId)
  if (vehicleId) query = query.eq('vehicle_id', vehicleId)

  const term = q?.trim()
  if (term) {
    const plate = normalizePlate(term)
    if (/^(loc-?)?\d{1,7}$/i.test(term)) query = query.eq('rental.number', Number(term.replace(/\D/g, '')))
    else if (/^[A-Z0-9-\s]{3,8}$/i.test(term) && /\d/.test(term) && plate.length >= 3) query = query.like('vehicle.plate', `%${plate}%`)
    else query = query.ilike('driver.search_name', `%${normalizeSearch(term)}%`)
  }

  // Sempre do vencimento mais antigo para o mais novo (pedido do locador).
  switch (filter) {
    case 'vencidas':
      query = query.in('status', ['em_aberto', 'parcialmente_pago']).lt('due_date', today)
      break
    case 'a_vencer':
      query = query.in('status', ['em_aberto', 'parcialmente_pago']).gte('due_date', today).lte('due_date', addDays(today, 7))
      break
    case 'abertas':
      query = query.in('status', ['em_aberto', 'parcialmente_pago'])
      break
    case 'pagas':
      query = query.eq('status', 'pago')
      break
    case 'canceladas':
      query = query.eq('status', 'cancelado')
      break
    default:
      query = query.neq('status', 'cancelado')
  }

  const from = (page - 1) * PAGE_SIZE
  const { data, count, error } = await query
    .order('due_date', { ascending: true })
    .order('installment_number', { ascending: true })
    .range(from, from + PAGE_SIZE - 1)
  if (error) throw error
  return { items: (data ?? []) as unknown as ReceivableListItem[], total: count ?? 0, today }
}

export async function getReceivable(id: string) {
  if (!isUuid(id)) return null
  const supabase = await createClient()
  const { data: rc, error } = await supabase
    .from('receivables')
    .select('*, rental:rentals(id, number, status, billing_period, late_fine_percent, late_interest_percent, start_date, payment_method), driver:drivers(id, full_name, cpf, mobile_phone, whatsapp), vehicle:vehicles(id, plate, brand, model)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!rc) return null
  const [payments, adjustments] = await Promise.all([
    supabase
      .from('payments')
      .select('*, author:profiles!payments_created_by_fkey(full_name), reverser:profiles!payments_reversed_by_fkey(full_name)')
      .eq('receivable_id', id)
      .order('receipt_number'),
    supabase
      .from('receivable_adjustments')
      .select('*, author:profiles!receivable_adjustments_created_by_fkey(full_name), payment:payments(receipt_number)')
      .eq('receivable_id', id)
      .order('created_at'),
  ])
  if (payments.error) throw payments.error
  if (adjustments.error) throw adjustments.error
  return { receivable: rc, payments: payments.data ?? [], adjustments: adjustments.data ?? [] }
}

/** Parcelas de uma locação com pagamentos (para a aba Cobranças). */
export async function listRentalPayments(rentalId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('payments')
    .select('id, receipt_number, receivable_id, paid_on, amount, method, reversed_at')
    .eq('rental_id', rentalId)
    .order('receipt_number')
  if (error) throw error
  return data ?? []
}

// --- Recebimentos ------------------------------------------------------------------

export async function listPayments({ period, q, page, includeReversed }: { period: Period; q?: string; page: number; includeReversed?: boolean }) {
  const supabase = await createClient()
  let query = supabase
    .from('payments')
    .select(
      'id, receipt_number, paid_on, amount, method, reference, reversed_at, ' +
        'receivable:receivables!inner(id, kind, installment_number, due_date), rental:rentals!inner(id, number), ' +
        'driver:drivers!inner(id, full_name, search_name), vehicle:vehicles!inner(id, plate)',
      { count: 'exact' },
    )
    .gte('paid_on', period.from)
    .lte('paid_on', period.to)
  if (!includeReversed) query = query.is('reversed_at', null)
  const term = q?.trim()
  if (term) {
    const plate = normalizePlate(term)
    if (/^\d{1,9}$/.test(term)) query = query.eq('receipt_number', Number(term))
    else if (/^[A-Z0-9-\s]{3,8}$/i.test(term) && /\d/.test(term) && plate.length >= 3) query = query.like('vehicle.plate', `%${plate}%`)
    else query = query.ilike('driver.search_name', `%${normalizeSearch(term)}%`)
  }
  const from = (page - 1) * PAGE_SIZE
  const { data, count, error } = await query
    .order('paid_on', { ascending: false })
    .order('receipt_number', { ascending: false })
    .range(from, from + PAGE_SIZE - 1)
  if (error) throw error
  type Row = {
    id: string; receipt_number: number; paid_on: string; amount: number; method: Enums['payment_method']; reference: string | null
    reversed_at: string | null
    receivable: { id: string; kind: Enums['receivable_kind']; installment_number: number; due_date: string }
    rental: { id: string; number: number }; driver: { id: string; full_name: string }; vehicle: { id: string; plate: string }
  }
  return { items: (data ?? []) as unknown as Row[], total: count ?? 0 }
}

export async function getPayment(id: string) {
  if (!isUuid(id)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('payments')
    .select(
      '*, receivable:receivables(id, kind, installment_number, due_date, period_start, period_end, original_amount, updated_amount, balance_amount, status), ' +
        'rental:rentals(id, number), driver:drivers(id, full_name, cpf), vehicle:vehicles(id, plate, brand, model, color), ' +
        'author:profiles!payments_created_by_fkey(full_name), reverser:profiles!payments_reversed_by_fkey(full_name)',
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const { data: adjustments } = await supabase
    .from('receivable_adjustments')
    .select('kind, amount, reversed_at')
    .eq('payment_id', id)
  type Payment = Database['public']['Tables']['payments']['Row'] & {
    receivable: {
      id: string; kind: Enums['receivable_kind']; installment_number: number; due_date: string; period_start: string | null
      period_end: string | null; original_amount: number; updated_amount: number; balance_amount: number; status: Enums['receivable_status']
    }
    rental: { id: string; number: number }
    driver: { id: string; full_name: string; cpf: string }
    vehicle: { id: string; plate: string; brand: string; model: string; color: string }
    author: { full_name: string } | null
    reverser: { full_name: string } | null
  }
  return { payment: data as unknown as Payment, adjustments: adjustments ?? [] }
}

// --- Despesas operacionais ---------------------------------------------------------

export const EXPENSE_FILTERS = [
  { value: 'pendentes', label: 'A pagar' },
  { value: 'vencidas', label: 'Vencidas' },
  { value: 'pagas', label: 'Pagas' },
  { value: 'canceladas', label: 'Canceladas' },
] as const

export async function listExpenses({ filter, q, page, period, vehicleId }: {
  filter?: string; q?: string; page: number; period: Period | null; vehicleId?: string
}) {
  const supabase = await createClient()
  const today = todayISO()
  let query = supabase
    .from('expenses')
    .select('id, number, category, description, competence_date, due_date, amount, status, paid_on, supplier, recurrence_id, vehicle:vehicles(id, plate, brand, model)', { count: 'exact' })
  if (period) query = query.gte('competence_date', period.from).lte('competence_date', period.to)
  if (vehicleId) query = query.eq('vehicle_id', vehicleId)
  switch (filter) {
    case 'pendentes':
      query = query.eq('status', 'pendente')
      break
    case 'vencidas':
      query = query.eq('status', 'pendente').lt('due_date', today)
      break
    case 'pagas':
      query = query.eq('status', 'pago')
      break
    case 'canceladas':
      query = query.eq('status', 'cancelado')
      break
    default:
      query = query.neq('status', 'cancelado')
  }
  const term = q?.trim()
  if (term) {
    const safe = term.replace(/[%_,()]/g, ' ')
    query = query.or(`description.ilike.%${safe}%,supplier.ilike.%${safe}%`)
  }
  const from = (page - 1) * PAGE_SIZE
  const { data, count, error } = await query
    .order('due_date', { ascending: true, nullsFirst: false })
    .order('competence_date')
    .order('number')
    .range(from, from + PAGE_SIZE - 1)
  if (error) throw error
  return { items: data ?? [], total: count ?? 0, today }
}

export async function getExpense(id: string) {
  if (!isUuid(id)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('expenses')
    .select('*, vehicle:vehicles(id, plate, brand, model), author:profiles!expenses_created_by_fkey(full_name), recurrence:expense_recurrences(id, number, frequency, description)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data
}

// --- Despesas recorrentes ---------------------------------------------------------

export type Recurrence = Database['public']['Tables']['expense_recurrences']['Row'] & {
  vehicle: { id: string; plate: string; brand: string; model: string } | null
}
export type RecurrenceListItem = Recurrence & { active: boolean; next: { id: string; competence_date: string; amount: number } | null }

/** Recorrências (ativas primeiro) com o próximo lançamento a pagar. */
export async function listRecurrences({ vehicleId }: { vehicleId?: string } = {}): Promise<RecurrenceListItem[]> {
  const supabase = await createClient()
  const today = todayISO()
  let query = supabase.from('expense_recurrences').select('*, vehicle:vehicles(id, plate, brand, model)').order('created_at', { ascending: false })
  if (vehicleId) query = query.eq('vehicle_id', vehicleId)
  const { data, error } = await query
  if (error) throw error
  const rows = (data ?? []) as unknown as Recurrence[]
  const next = new Map<string, { id: string; competence_date: string; amount: number }>()
  if (rows.length) {
    const { data: pending, error: pendingError } = await supabase
      .from('expenses')
      .select('id, recurrence_id, competence_date, amount')
      .in('recurrence_id', rows.map((r) => r.id))
      .eq('status', 'pendente')
      .gte('competence_date', today)
      .order('competence_date')
    if (pendingError) throw pendingError
    for (const p of pending ?? []) if (p.recurrence_id && !next.has(p.recurrence_id)) next.set(p.recurrence_id, p)
  }
  return rows
    .map((r) => ({ ...r, active: !r.end_date || r.end_date >= today, next: next.get(r.id) ?? null }))
    .sort((a, b) => Number(b.active) - Number(a.active))
}

export async function getRecurrence(id: string) {
  if (!isUuid(id)) return null
  const supabase = await createClient()
  const [{ data, error }, occurrences] = await Promise.all([
    supabase.from('expense_recurrences').select('*, vehicle:vehicles(id, plate, brand, model), author:profiles!expense_recurrences_created_by_fkey(full_name)')
      .eq('id', id).maybeSingle(),
    supabase.from('expenses').select('id, number, competence_date, due_date, amount, status, paid_on, description')
      .eq('recurrence_id', id).order('due_date', { ascending: true, nullsFirst: false }).order('competence_date'),
  ])
  if (error) throw error
  if (occurrences.error) throw occurrences.error
  if (!data) return null
  type Row = Recurrence & { author: { full_name: string } | null }
  return { recurrence: data as unknown as Row, occurrences: occurrences.data ?? [] }
}

/** Ordem das telas de despesas: vencimento crescente (sem vencimento: pela data da despesa). */
export function sortByDue<T extends { due_date: string | null; competence_date: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => (a.due_date ?? a.competence_date).localeCompare(b.due_date ?? b.competence_date) || a.competence_date.localeCompare(b.competence_date))
}

/** Últimas despesas e próximas a pagar de um veículo (aba Manutenção do veículo). */
export async function listVehicleExpenses(vehicleId: string, limit = 6) {
  const supabase = await createClient()
  const today = todayISO()
  const columns = 'id, number, category, description, competence_date, due_date, amount, status, recurrence_id'
  const [upcoming, recent] = await Promise.all([
    supabase.from('expenses').select(columns).eq('vehicle_id', vehicleId).eq('status', 'pendente').gte('competence_date', today)
      .order('due_date', { ascending: true, nullsFirst: false }).order('competence_date').limit(limit),
    // As mais recentes (limite) e, na tela, da menor para a maior data de vencimento.
    supabase.from('expenses').select(columns).eq('vehicle_id', vehicleId).neq('status', 'cancelado').lt('competence_date', today)
      .order('competence_date', { ascending: false }).limit(limit),
  ])
  if (upcoming.error) throw upcoming.error
  if (recent.error) throw recent.error
  return { upcoming: upcoming.data ?? [], recent: sortByDue(recent.data ?? []) }
}

// --- Previsão de resultado (calculada no banco) -------------------------------------

export type ForecastMonth = Database['public']['Functions']['finance_forecast']['Returns'][number]

export async function getForecast(period: { from: string; to: string }, vehicleId?: string): Promise<ForecastMonth[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('finance_forecast', { p_from: period.from, p_to: period.to, p_vehicle: vehicleId ?? undefined })
  if (error) throw error
  return data ?? []
}

export type FlowPeriod = Database['public']['Functions']['finance_periods']['Returns'][number]

/** Previsto × realizado por semana ou mês (calculado no banco). */
export async function getFinancePeriods(period: { from: string; to: string }, grain: 'semana' | 'mes', vehicleId?: string): Promise<FlowPeriod[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('finance_periods', { p_from: period.from, p_to: period.to, p_grain: grain, p_vehicle: vehicleId ?? undefined })
  if (error) throw error
  return data ?? []
}

/** Despesas a pagar com competência no período (lista da previsão). */
export async function listPendingExpenses(period: { from: string; to: string }, vehicleId?: string, limit = 40) {
  const supabase = await createClient()
  let query = supabase
    .from('expenses')
    .select('id, number, category, description, competence_date, due_date, amount, status, recurrence_id, vehicle:vehicles(id, plate)', { count: 'exact' })
    .eq('status', 'pendente')
    .gte('competence_date', period.from)
    .lte('competence_date', period.to)
  if (vehicleId) query = query.eq('vehicle_id', vehicleId)
  const { data, count, error } = await query.order('due_date', { ascending: true, nullsFirst: false }).order('competence_date').limit(limit)
  if (error) throw error
  return { items: data ?? [], total: count ?? 0 }
}

export async function getVehicleOptions() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicles')
    .select('id, plate, brand, model, odometer_km, status')
    .is('deleted_at', null)
    .order('brand')
    .order('model')
  if (error) throw error
  return data ?? []
}

// --- Cauções -----------------------------------------------------------------------

export const DEPOSIT_FILTERS = [
  { value: 'a_receber', label: 'A receber' },
  { value: 'em_poder', label: 'Com saldo' },
  { value: 'a_devolver', label: 'A devolver (encerradas)' },
] as const

export async function listDeposits({ filter, page }: { filter?: string; page: number }) {
  const supabase = await createClient()
  let query = supabase
    .from('rental_deposits')
    .select('*, driver:drivers(id, full_name), vehicle:vehicles(id, plate)', { count: 'exact' })
    .gt('contracted', 0)
  switch (filter) {
    case 'a_receber':
      query = query.neq('status', 'cancelada').gt('to_receive', 0)
      break
    case 'em_poder':
      query = query.gt('balance', 0)
      break
    case 'a_devolver':
      query = query.gt('balance', 0).in('status', ['encerrada', 'cancelada'])
      break
  }
  const from = (page - 1) * PAGE_SIZE
  const { data, count, error } = await query.order('number', { ascending: false }).range(from, from + PAGE_SIZE - 1)
  if (error) throw error
  type Row = {
    rental_id: string; number: number; status: Enums['rental_status']; start_date: string
    contracted: number; received: number; discounted: number; refunded: number; balance: number; to_receive: number
    last_received_on: string | null
    driver: { id: string; full_name: string } | null; vehicle: { id: string; plate: string } | null
  }
  return { items: (data ?? []) as unknown as Row[], total: count ?? 0 }
}

export async function getRentalDeposit(rentalId: string) {
  const supabase = await createClient()
  const [summary, movements] = await Promise.all([
    supabase.from('rental_deposits').select('*').eq('rental_id', rentalId).maybeSingle(),
    supabase
      .from('deposit_movements')
      .select('*, author:profiles!deposit_movements_created_by_fkey(full_name)')
      .eq('rental_id', rentalId)
      .order('moved_on')
      .order('created_at'),
  ])
  if (summary.error) throw summary.error
  if (movements.error) throw movements.error
  return { summary: summary.data, movements: movements.data ?? [] }
}

/** Payback do veículo (cálculo oficial em public.vehicle_payback). */
export type VehiclePayback = {
  status: 'sem_valor' | 'em_andamento' | 'alcancado'
  acquisition_value: number | null
  acquisition_date: string | null
  received: number
  remaining?: number
  progress_pct?: number
  open_scheduled: number
  overdue: number
  active_rental: number | null
  reached_on?: string | null
  months_to_reach?: number | null
  monthly_pace?: number | null
  method?: 'parcelas' | 'parcelas_e_aluguel' | 'aluguel_atual' | 'media_recebimentos' | 'sem_previsao'
  forecast_date?: string | null
  months_to_forecast?: number | null
  months_since_acquisition?: number | null
}

export async function getVehiclePayback(vehicleId: string): Promise<VehiclePayback | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('vehicle_payback', { p_vehicle: vehicleId })
  if (error) {
    console.error('[payback] vehicle_payback', error)
    return null
  }
  return data as unknown as VehiclePayback
}
