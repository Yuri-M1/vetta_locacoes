import Link from 'next/link'
import { CalendarClock } from 'lucide-react'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import type { PlannedMaintenance } from '@/modules/maintenance/records-queries'

/** Manutenções previstas em aberto: data, veículo e custo estimado. */
export function PlannedList({ items, today, showVehicle = true }: { items: PlannedMaintenance[]; today: string; showVehicle?: boolean }) {
  return (
    <ul className="grid gap-2" data-testid="planned-list">
      {items.map((p) => {
        const late = p.planned_date < today
        return (
          <li key={p.id}>
            <Link href={`/manutencao/previstas/${p.id}`}
              className="flex items-start justify-between gap-3 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50">
              <span className="flex min-w-0 gap-3">
                <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">
                    {p.description}
                    {showVehicle && <> · <span className="font-mono">{formatPlate(p.vehicle.plate)}</span> <span className="text-muted-foreground">{p.vehicle.brand} {p.vehicle.model}</span></>}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDate(p.planned_date)} · {p.category.name}
                    {p.planned_km !== null && <> · {p.planned_km.toLocaleString('pt-BR')} km</>}
                  </span>
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-mono text-sm">{Number(p.estimated_amount) ? formatBRL(p.estimated_amount) : '—'}</span>
                {late && <StatusBadge label="Atrasada" tone="warning" />}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
