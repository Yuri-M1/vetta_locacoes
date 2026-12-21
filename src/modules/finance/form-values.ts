import { toMoneyInput } from '@/lib/br/money'
import type { ExpenseInput, RecurrenceInput } from '@/schemas/finance'
import type { Database } from '@/types/database'

// Fora dos módulos 'use client': usado pelas páginas (servidor).
type ExpenseRow = Database['public']['Tables']['expenses']['Row']
type RecurrenceRow = Database['public']['Tables']['expense_recurrences']['Row']

export function emptyRecurrence(today: string, vehicleId = ''): RecurrenceInput {
  return {
    category: '' as RecurrenceInput['category'], vehicle_id: vehicleId, description: '', amount: '', frequency: 'mensal' as RecurrenceInput['frequency'],
    start_date: today, end_date: '', payment_method: '', supplier: '', notes: '',
  }
}

export function recurrenceToForm(r: RecurrenceRow): RecurrenceInput {
  return {
    category: r.category, vehicle_id: r.vehicle_id ?? '', description: r.description, amount: toMoneyInput(r.amount), frequency: r.frequency,
    start_date: r.start_date, end_date: r.end_date ?? '', payment_method: r.payment_method ?? '', supplier: r.supplier ?? '', notes: r.notes ?? '',
  }
}

export function emptyExpense(today: string, vehicleId = ''): ExpenseInput {
  return {
    category: '' as ExpenseInput['category'], vehicle_id: vehicleId, description: '', competence_date: today, due_date: '', amount: '',
    status: 'pendente', paid_on: '', payment_method: '', supplier: '', notes: '',
  }
}

export function expenseToForm(e: ExpenseRow): ExpenseInput {
  return {
    category: e.category, vehicle_id: e.vehicle_id ?? '', description: e.description, competence_date: e.competence_date,
    due_date: e.due_date ?? '', amount: toMoneyInput(e.amount), status: e.status === 'pago' ? 'pago' : 'pendente',
    paid_on: e.paid_on ?? '', payment_method: e.payment_method ?? '', supplier: e.supplier ?? '', notes: e.notes ?? '',
  }
}
