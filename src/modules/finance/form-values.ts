import { toMoneyInput } from '@/lib/br/money'
import type { ExpenseInput } from '@/schemas/finance'
import type { Database } from '@/types/database'

// Fora dos módulos 'use client': usado pelas páginas (servidor).
type ExpenseRow = Database['public']['Tables']['expenses']['Row']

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
