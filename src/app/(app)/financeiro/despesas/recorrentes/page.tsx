import type { Metadata } from 'next'
import Link from 'next/link'
import { Plus, Repeat } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { RecurrenceList } from '@/components/finance/recurrence-list'
import { formatBRL } from '@/lib/br/money'
import { listRecurrences } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Despesas recorrentes' }

export default async function RecurrencesPage() {
  const profile = await requirePermission('finance.view')
  const items = await listRecurrences()
  const active = items.filter((r) => r.active)
  // Custo mensal aproximado: semanais × 52/12.
  const monthly = active.reduce((s, r) => s + Math.round(Number(r.amount) * (r.frequency === 'semanal' ? 52 / 12 : 1) * 100), 0) / 100
  const newHref = '/financeiro/despesas/nova?tipo=recorrente'
  return (
    <>
      <PageHeader eyebrow="Despesas" title="Despesas recorrentes"
        description={active.length ? `${active.length} ativa(s) · cerca de ${formatBRL(monthly)} por mês` : 'Seguro, rastreador e outras despesas que se repetem.'}
        actions={can(profile.role, 'finance.manage') ? <Button asChild><Link href={newHref}><Plus /> Nova recorrente</Link></Button> : undefined} />
      {items.length === 0 ? (
        <EmptyState icon={Repeat} title="Nenhuma despesa recorrente" description="Cadastre o seguro, a locação do rastreador e outras despesas semanais ou mensais para prever o resultado dos próximos meses."
          action={can(profile.role, 'finance.manage') ? <Button asChild><Link href={newHref}><Plus /> Nova recorrente</Link></Button> : undefined} />
      ) : (
        <RecurrenceList items={items} />
      )}
    </>
  )
}
