import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { MAINTENANCE_KINDS, PAYABLE_STATUS } from '@/lib/labels'
import type { MaintenanceListItem } from '@/modules/maintenance/records-queries'

export function MaintenanceList({ items, showVehicle = true }: { items: MaintenanceListItem[]; showVehicle?: boolean }) {
  return (
    <ul className="grid gap-2">
      {items.map((m) => (
        <li key={m.id}>
          <Link href={`/manutencao/${m.id}`} className={`flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50 ${m.payment_status === 'cancelado' ? 'opacity-60' : ''}`}>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="truncate font-semibold">{m.category.name}{showVehicle && <> · <span className="font-mono">{formatPlate(m.vehicle.plate)}</span></>}</p>
                <p className={`shrink-0 font-mono font-semibold ${m.payment_status === 'cancelado' ? 'line-through' : ''}`}>{formatBRL(m.total_amount)}</p>
              </div>
              <p className="mt-0.5 truncate text-sm text-muted-foreground">{m.description}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                <span>{formatDate(m.service_date)} · {MAINTENANCE_KINDS[m.kind]}{m.odometer_km !== null ? ` · ${m.odometer_km.toLocaleString('pt-BR')} km` : ''}{m.supplier ? ` · ${m.supplier}` : ''}</span>
                <StatusBadge {...PAYABLE_STATUS[m.payment_status]} />
              </p>
            </div>
            <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}
