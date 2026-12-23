import Link from 'next/link'
import { Repeat } from 'lucide-react'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { EXPENSE_CATEGORIES, PAYABLE_STATUS } from '@/lib/labels'
import type { Database } from '@/types/database'

type Item = Pick<Database['public']['Tables']['expenses']['Row'], 'id' | 'category' | 'description' | 'competence_date' | 'amount' | 'status' | 'recurrence_id'>

/** Lista compacta de despesas (ex.: aba Manutenção do veículo). */
export function ExpenseMiniList({ items, today }: { items: Item[]; today: string }) {
  return (
    <ul className="grid gap-2">
      {items.map((e) => (
        <li key={e.id}>
          <Link href={`/financeiro/despesas/${e.id}`}
            className="flex items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50">
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                {e.recurrence_id && <Repeat className="size-3.5 shrink-0 text-signal" aria-label="Recorrente" />}
                <span className="truncate">{e.description}</span>
              </span>
              <span className="block text-xs text-muted-foreground">{formatDate(e.competence_date)} · {EXPENSE_CATEGORIES[e.category]}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="font-mono text-sm">{formatBRL(e.amount)}</span>
              {(e.status !== 'pendente' || e.competence_date < today) && <StatusBadge {...PAYABLE_STATUS[e.status]} />}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
