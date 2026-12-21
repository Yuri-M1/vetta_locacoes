import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { todayISO } from '@/lib/br/date'
import { recurrenceToForm } from '@/modules/finance/form-values'
import { getRecurrence, getVehicleOptions } from '@/modules/finance/queries'
import { RecurrenceForm } from '@/modules/finance/recurrence-form'

export const metadata: Metadata = { title: 'Editar despesa recorrente' }

export default async function EditRecurrencePage({ params }: PageProps<'/financeiro/despesas/recorrentes/[id]/editar'>) {
  await requirePermission('finance.manage')
  const { id } = await params
  const [data, vehicles] = await Promise.all([getRecurrence(id), getVehicleOptions()])
  if (!data) notFound()
  const today = todayISO()
  if (data.recurrence.end_date && data.recurrence.end_date < today) redirect(`/financeiro/despesas/recorrentes/${id}`)
  return (
    <>
      <PageHeader eyebrow={`Despesa recorrente nº ${data.recurrence.number}`} title="Editar despesa recorrente" />
      <RecurrenceForm recurrenceId={id} defaults={recurrenceToForm(data.recurrence)} vehicles={vehicles} today={today} />
    </>
  )
}
