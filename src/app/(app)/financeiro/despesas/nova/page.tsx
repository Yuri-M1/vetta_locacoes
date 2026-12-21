import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { todayISO } from '@/lib/br/date'
import { firstParam } from '@/lib/search'
import { emptyExpense } from '@/modules/finance/form-values'
import { ExpenseForm } from '@/modules/finance/expense-form'
import { getVehicleOptions } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Nova despesa' }

export default async function NewExpensePage({ searchParams }: PageProps<'/financeiro/despesas/nova'>) {
  await requirePermission('finance.manage')
  const vehicleId = firstParam((await searchParams).veiculo)
  const today = todayISO()
  const vehicles = await getVehicleOptions()
  const defaults = emptyExpense(today, vehicles.some((v) => v.id === vehicleId) ? vehicleId : '')
  return (
    <>
      <PageHeader eyebrow="Despesas" title="Nova despesa" />
      <ExpenseForm defaults={defaults} vehicles={vehicles} today={today} />
    </>
  )
}
