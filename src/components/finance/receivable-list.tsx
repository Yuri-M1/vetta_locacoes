import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { RECEIVABLE_SITUATION } from '@/lib/labels'
import { formatRentalNumber, receivableSituation } from '@/lib/rentals'
import type { ReceivableListItem } from '@/modules/finance/queries'

export function receivableLabel(r: Pick<ReceivableListItem, 'kind' | 'installment_number'>) {
  return r.kind === 'aluguel' ? `Parcela ${r.installment_number}` : 'Km excedente'
}

/** Parcelas (contas a receber): cartões no celular, tabela no desktop. */
export function ReceivableList({ items, today, hide }: { items: ReceivableListItem[]; today: string; hide?: 'driver' }) {
  return (
    <>
      <ul className="grid gap-2 md:hidden">
        {items.map((r) => {
          const sit = receivableSituation(r.status, r.due_date, today)
          return (
            <li key={r.id}>
              <Link href={`/financeiro/parcelas/${r.id}`} className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 active:bg-secondary">
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate font-semibold">{hide === 'driver' ? `${receivableLabel(r)} · ${formatRentalNumber(r.rental.number)}` : r.driver.full_name}</p>
                    <StatusBadge {...RECEIVABLE_SITUATION[sit]} />
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Vence {formatDate(r.due_date)} · {hide === 'driver' ? formatPlate(r.vehicle.plate) : `${receivableLabel(r)} · ${formatRentalNumber(r.rental.number)}`}
                  </p>
                  <p className="mt-1 flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-mono">{formatBRL(r.updated_amount)}</span>
                    {r.status !== 'cancelado' && r.status !== 'pago' && Number(r.amount_paid) > 0 && (
                      <span className="text-xs text-muted-foreground">saldo <span className="font-mono text-foreground">{formatBRL(r.balance_amount)}</span></span>
                    )}
                  </p>
                </div>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          )
        })}
      </ul>

      <div className="hidden overflow-hidden rounded-xl bg-card shadow-card ring-1 ring-foreground/10 md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Vencimento</th>
              {hide !== 'driver' && <th className="px-4 py-3 font-medium">Motorista</th>}
              <th className="px-4 py-3 font-medium">Referente a</th>
              <th className="px-4 py-3 text-right font-medium">Valor</th>
              <th className="px-4 py-3 text-right font-medium">Pago</th>
              <th className="px-4 py-3 text-right font-medium">Saldo</th>
              <th className="px-4 py-3 font-medium">Situação</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => {
              const sit = receivableSituation(r.status, r.due_date, today)
              return (
                <tr key={r.id} className="border-b border-border/60 last:border-0 hover:bg-secondary/50">
                  <td className="px-4 py-3 font-mono">
                    <Link href={`/financeiro/parcelas/${r.id}`} className="hover:text-signal">{formatDate(r.due_date)}</Link>
                  </td>
                  {hide !== 'driver' && (
                    <td className="max-w-56 truncate px-4 py-3">
                      <Link href={`/financeiro/parcelas/${r.id}`} className="font-medium hover:text-signal">{r.driver.full_name}</Link>
                    </td>
                  )}
                  <td className="px-4 py-3 text-muted-foreground">
                    {receivableLabel(r)} · <span className="font-mono">{formatRentalNumber(r.rental.number)}</span> · <span className="font-mono">{formatPlate(r.vehicle.plate)}</span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono">{formatBRL(r.updated_amount)}</td>
                  <td className="px-4 py-3 text-right font-mono text-muted-foreground">{Number(r.amount_paid) ? formatBRL(r.amount_paid) : '—'}</td>
                  <td className="px-4 py-3 text-right font-mono">{r.status === 'cancelado' ? '—' : formatBRL(r.balance_amount)}</td>
                  <td className="px-4 py-3"><StatusBadge {...RECEIVABLE_SITUATION[sit]} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
