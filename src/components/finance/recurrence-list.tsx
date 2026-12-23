import Link from 'next/link'
import { ChevronRight, Repeat } from 'lucide-react'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { EXPENSE_CATEGORIES, EXPENSE_FREQUENCIES } from '@/lib/labels'
import type { RecurrenceListItem } from '@/modules/finance/queries'

/** Despesas recorrentes com valor, repetição e próximo lançamento. */
export function RecurrenceList({ items, showVehicle = true }: { items: RecurrenceListItem[]; showVehicle?: boolean }) {
  return (
    <ul className="grid gap-2">
      {items.map((r) => (
        <li key={r.id}>
          <Link href={`/financeiro/despesas/recorrentes/${r.id}`}
            className={`flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50 ${r.active ? '' : 'opacity-60'}`}>
            <Repeat className="size-5 shrink-0 text-signal" aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="truncate font-semibold">{r.description}</p>
                <p className="shrink-0 font-mono font-semibold">{formatBRL(r.amount)}<span className="text-xs font-normal text-muted-foreground">/{r.frequency === 'semanal' ? 'sem.' : 'mês'}</span></p>
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                <span>{EXPENSE_CATEGORIES[r.category]} · {EXPENSE_FREQUENCIES[r.frequency]}</span>
                {showVehicle && <span>· {r.vehicle ? <span className="font-mono">{formatPlate(r.vehicle.plate)}</span> : 'Operação geral'}</span>}
                {r.active
                  ? <span>· {r.next ? `próximo ${formatDate(r.next.competence_date)}` : 'sem lançamentos a pagar'}{r.end_date ? ` · até ${formatDate(r.end_date)}` : ''}</span>
                  : <StatusBadge label={`Encerrada em ${formatDate(r.end_date)}`} tone="neutral" />}
              </p>
            </div>
            <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}
