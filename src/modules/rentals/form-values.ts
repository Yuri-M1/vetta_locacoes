import { toMoneyInput } from '@/lib/br/money'
import { addDaysISO } from '@/lib/br/cnh'
import type { RentalInput } from '@/schemas/rentals'
import { lastFirstDueDate } from '@/lib/rentals'
import type { Database } from '@/types/database'

// Fora do módulo 'use client' do formulário: usado também pelas páginas (servidor).
type RentalRow = Database['public']['Tables']['rentals']['Row']

const pctInput = (n: number | null | undefined) => (n === null || n === undefined ? '' : n.toFixed(2).replace('.', ','))

export function emptyRental(today: string, prefill: { driverId?: string; vehicleId?: string; lateFine?: number | null; lateInterest?: number | null } = {}): RentalInput {
  return {
    driver_id: prefill.driverId ?? '', vehicle_id: prefill.vehicleId ?? '', start_date: today,
    expected_end_date: addDaysISO(today, 90), billing_period: 'semanal', rent_amount: '', fee_amount: '', fee_description: '',
    discount_amount: '', first_due_date: lastFirstDueDate(today, 'semanal'), deposit_amount: '', payment_method: 'pix', km_limit: '', excess_km_fee: '', late_fine_percent: pctInput(prefill.lateFine), late_interest_percent: pctInput(prefill.lateInterest),
    maintenance_policy: '', fuel_policy: '', insurance_terms: '', contract_kind: 'locacao', notes: '', allow_concurrent: false,
  }
}

export function rentalToForm(r: RentalRow): RentalInput {
  return {
    driver_id: r.driver_id, vehicle_id: r.vehicle_id, start_date: r.start_date, expected_end_date: r.expected_end_date,
    billing_period: r.billing_period, rent_amount: toMoneyInput(r.rent_amount),
    fee_amount: Number(r.fee_amount) ? toMoneyInput(r.fee_amount) : '', fee_description: r.fee_description ?? '',
    discount_amount: Number(r.discount_amount) ? toMoneyInput(r.discount_amount) : '', first_due_date: r.first_due_date,
    deposit_amount: Number(r.deposit_amount) ? toMoneyInput(r.deposit_amount) : '', payment_method: r.payment_method ?? '',
    km_limit: r.km_limit?.toString() ?? '', excess_km_fee: toMoneyInput(r.excess_km_fee),
    late_fine_percent: r.late_fine_percent === null ? '' : String(r.late_fine_percent).replace('.', ','),
    late_interest_percent: r.late_interest_percent === null ? '' : String(r.late_interest_percent).replace('.', ','),
    maintenance_policy: r.maintenance_policy ?? '', fuel_policy: r.fuel_policy ?? '', insurance_terms: r.insurance_terms ?? '',
    contract_kind: r.contract_kind, notes: r.notes ?? '', allow_concurrent: r.allow_concurrent,
  }
}
