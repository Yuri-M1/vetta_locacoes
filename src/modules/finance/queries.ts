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

  let ascending = false
  switch (filter) {
    case 'vencidas':
      query = query.in('status', ['em_aberto', 'parcialmente_pago']).lt('due_date', today)
      ascending = true
      break
    case 'a_vencer':
      query = query.in('status', ['em_aberto', 'parcialmente_pago']).gte('due_date', today).lte('due_date', addDays(today, 7))
      ascending = true
      break
    case 'abertas':
      query = query.in('status', ['em_aberto', 'parcialmente_pago'])
      ascending = true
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
    .order('due_date', { ascending })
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
    .select('id, number, category, description, competence_date, due_date, amount, status, paid_on, supplier, vehicle:vehicles(id, plate, brand, model)', { count: 'exact' })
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
    .order('competence_date', { ascending: false })
    .order('number', { ascending: false })
    .range(from, from + PAGE_SIZE - 1)
  if (error) throw error
  return { items: data ?? [], total: count ?? 0, today }
}

export async function getExpense(id: string) {
  if (!isUuid(id)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('expenses')
    .select('*, vehicle:vehicles(id, plate, brand, model), author:profiles!expenses_created_by_fkey(full_name)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data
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
