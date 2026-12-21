import type { Metadata } from 'next'
import Link from 'next/link'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { todayISO } from '@/lib/br/date'
import { firstParam } from '@/lib/search'
import { cn } from '@/lib/utils'
import { emptyExpense, emptyRecurrence } from '@/modules/finance/form-values'
import { ExpenseForm } from '@/modules/finance/expense-form'
import { RecurrenceForm } from '@/modules/finance/recurrence-form'
import { getVehicleOptions } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Nova despesa' }

export default async function NewExpensePage({ searchParams }: PageProps<'/financeiro/despesas/nova'>) {
  await requirePermission('finance.manage')
  const sp = await searchParams
  const vehicleParam = firstParam(sp.veiculo)
  const recurring = firstParam(sp.tipo) === 'recorrente'
  const today = todayISO()
  const vehicles = await getVehicleOptions()
  const vehicleId = vehicles.some((v) => v.id === vehicleParam) ? vehicleParam! : ''
  const href = (tipo?: string) => {
    const p = new URLSearchParams()
    if (vehicleId) p.set('veiculo', vehicleId)
    if (tipo) p.set('tipo', tipo)
    const q = p.toString()
    return `/financeiro/despesas/nova${q ? `?${q}` : ''}`
  }
  const tabs = [
    { label: 'Pontual', href: href(), active: !recurring },
    { label: 'Recorrente (semanal ou mensal)', href: href('recorrente'), active: recurring },
  ]
  return (
    <>
      <PageHeader eyebrow="Despesas" title="Nova despesa" description="Seguro, rastreador, IPVA e demais despesas da frota ou da operação." />
      <nav aria-label="Tipo de despesa" className="mb-4 overflow-x-auto">
        <ul className="flex w-max gap-1 rounded-xl bg-secondary/60 p-1">
          {tabs.map((t) => (
            <li key={t.label}>
              <Link href={t.href} replace aria-current={t.active ? 'page' : undefined}
                className={cn('flex h-10 items-center rounded-lg px-3.5 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground',
                  t.active && 'bg-card text-foreground shadow-card')}>
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {recurring
        ? <RecurrenceForm defaults={emptyRecurrence(today, vehicleId)} vehicles={vehicles} today={today} />
        : <ExpenseForm defaults={emptyExpense(today, vehicleId)} vehicles={vehicles} today={today} />}
    </>
  )
}
