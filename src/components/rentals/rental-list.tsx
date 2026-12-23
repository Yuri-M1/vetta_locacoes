import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { RENTAL_STATUS } from '@/lib/labels'
import { formatRentalNumber } from '@/lib/rentals'
import type { RentalListItem } from '@/modules/rentals/queries'

export function rentLabel(r: Pick<RentalListItem, 'rent_amount' | 'billing_period'>) {
  return `${formatBRL(r.rent_amount)}/${r.billing_period === 'semanal' ? 'semana' : 'mês'}`
}

function period(r: RentalListItem) {
  return `${formatDate(r.start_date)} a ${formatDate(r.actual_end_date ?? r.expected_end_date)}`
}

/** Locações em cartões (celular) e tabela (desktop). `hide` omite a coluna redundante nas abas. */
export function RentalList({ rentals, hide }: { rentals: RentalListItem[]; hide?: 'driver' | 'vehicle' }) {
  return (
    <>
      <ul className="grid gap-2 md:hidden">
        {rentals.map((r) => (
          <li key={r.id}>
            <Link href={`/locacoes/${r.id}`} className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 active:bg-secondary">
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate font-semibold">{hide === 'driver' ? `${r.vehicle.brand} ${r.vehicle.model}` : r.driver.full_name}</p>
                  <StatusBadge {...RENTAL_STATUS[r.status]} />
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  <span className="font-mono text-foreground">{formatRentalNumber(r.number)}</span>
                  {hide !== 'vehicle' && <> · <span className="font-mono">{formatPlate(r.vehicle.plate)}</span></>}
                  {' · '}{rentLabel(r)}
                </p>
                <p className="text-xs text-muted-foreground">{period(r)}</p>
              </div>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-hidden rounded-xl bg-card shadow-card ring-1 ring-foreground/10 md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Locação</th>
              {hide !== 'driver' && <th className="px-4 py-3 font-medium">Motorista</th>}
              {hide !== 'vehicle' && <th className="px-4 py-3 font-medium">Veículo</th>}
              <th className="px-4 py-3 font-medium">Período</th>
              <th className="px-4 py-3 text-right font-medium">Aluguel</th>
              <th className="px-4 py-3 font-medium">Situação</th>
            </tr>
          </thead>
          <tbody>
            {rentals.map((r) => (
              <tr key={r.id} className="border-b border-border/60 last:border-0 hover:bg-secondary/60">
                <td className="px-4 py-3 font-mono font-semibold">
                  <Link href={`/locacoes/${r.id}`} className="hover:text-signal">{formatRentalNumber(r.number)}</Link>
                </td>
                {hide !== 'driver' && (
                  <td className="px-4 py-3"><Link href={`/locacoes/${r.id}`} className="font-semibold hover:text-signal">{r.driver.full_name}</Link></td>
                )}
                {hide !== 'vehicle' && (
                  <td className="px-4 py-3">
                    {r.vehicle.brand} {r.vehicle.model}
                    <span className="block font-mono text-xs text-muted-foreground">{formatPlate(r.vehicle.plate)}</span>
                  </td>
                )}
                <td className="px-4 py-3 text-xs">{period(r)}</td>
                <td className="px-4 py-3 text-right font-mono text-xs">{rentLabel(r)}</td>
                <td className="px-4 py-3"><StatusBadge {...RENTAL_STATUS[r.status]} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
