import Link from 'next/link'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate } from '@/lib/br/date'
import { formatPlate } from '@/lib/br/vehicle'
import { MAINTENANCE_ALERT_STATE } from '@/lib/labels'
import type { MaintenanceAlert } from '@/modules/maintenance/records-queries'

const km = (n: number | null) => (n === null ? null : `${n.toLocaleString('pt-BR')} km`)

function detail(a: MaintenanceAlert): string {
  if (a.state === 'sem_registro') {
    const every = [a.interval_km ? `a cada ${km(a.interval_km)}` : null, a.interval_months ? `a cada ${a.interval_months} ${a.interval_months === 1 ? 'mês' : 'meses'}` : null].filter(Boolean).join(' ou ')
    return `Nenhum registro desta manutenção${every ? ` (${every})` : ''}.`
  }
  const next = [a.next_km !== null ? km(a.next_km) : null, a.next_date ? formatDate(a.next_date) : null].filter(Boolean).join(' ou ')
  const last = [a.last_date ? formatDate(a.last_date) : null, a.last_km !== null ? km(a.last_km) : null].filter(Boolean).join(' · ')
  return `Próxima: ${next || '—'}${last ? ` · última: ${last}` : ''}`
}

/** Alertas de manutenção preventiva (estado calculado no banco). */
export function MaintenanceAlerts({ alerts, showVehicle = true, limit }: { alerts: MaintenanceAlert[]; showVehicle?: boolean; limit?: number }) {
  const shown = limit ? alerts.slice(0, limit) : alerts
  return (
    <ul className="grid gap-2">
      {shown.map((a) => (
        <li key={`${a.vehicle_id}-${a.category_id}`}>
          <Link href={a.planned_id ? `/manutencao/previstas/${a.planned_id}` : `/manutencao/nova?veiculo=${a.vehicle_id}&categoria=${a.category_id}`}
            className="flex items-start justify-between gap-3 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50">
            <span className="min-w-0">
              <span className="block text-sm font-medium">
                {a.category_name}
                {showVehicle && a.vehicle && <> · <span className="font-mono">{formatPlate(a.vehicle.plate)}</span> <span className="text-muted-foreground">{a.vehicle.brand} {a.vehicle.model}</span></>}
              </span>
              <span className="block text-xs text-muted-foreground">{detail(a)} · atual {km(a.odometer_km)}</span>
              {a.planned_date && <span className="block text-xs font-medium">Agendada para {formatDate(a.planned_date)}</span>}
            </span>
            <StatusBadge {...MAINTENANCE_ALERT_STATE[a.state]} />
          </Link>
        </li>
      ))}
    </ul>
  )
}
