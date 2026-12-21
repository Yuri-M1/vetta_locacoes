import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { todayISO } from '@/lib/br/date'
import { expenseToForm } from '@/modules/finance/form-values'
import { ExpenseForm } from '@/modules/finance/expense-form'
import { getExpense, getVehicleOptions } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Editar despesa' }

export default async function EditExpensePage({ params }: PageProps<'/financeiro/despesas/[id]/editar'>) {
  await requirePermission('finance.manage')
  const { id } = await params
  const [expense, vehicles] = await Promise.all([getExpense(id), getVehicleOptions()])
  if (!expense) notFound()
  if (expense.status === 'cancelado') redirect(`/financeiro/despesas/${id}`)
  return (
    <>
      <PageHeader eyebrow={`Despesa nº ${expense.number}`} title="Editar despesa" />
      <ExpenseForm expenseId={id} defaults={expenseToForm(expense)} vehicles={vehicles} today={todayISO()} />
    </>
  )
}
