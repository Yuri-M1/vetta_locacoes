import { AlertTriangle, CalendarClock } from 'lucide-react'
import { daysBetween, expiryState } from '@/lib/br/cnh'
import { formatDate } from '@/lib/br/date'
import { cn } from '@/lib/utils'

/** Selo de vencimento: vencido (vermelho), vencendo (laranja) ou nada quando em dia. */
export function ExpiryBadge({ label, date, today, alertDays, showOk = false }: {
  label: string
  date: string | null
  today: string
  alertDays: number
  showOk?: boolean
}) {
  const state = expiryState(date, today, alertDays)
  if (!state || (state === 'ok' && !showOk)) return null
  const days = date ? daysBetween(today, date) : 0
  const text =
    state === 'vencida'
      ? `${label} vencido${days < 0 ? ` há ${-days} ${-days === 1 ? 'dia' : 'dias'}` : ''}`
      : state === 'vencendo'
        ? `${label} vence ${days === 0 ? 'hoje' : `em ${days} ${days === 1 ? 'dia' : 'dias'}`}`
        : `${label}: ${formatDate(date)}`
  return (
    <span
      className={cn(
        'inline-flex min-h-6 items-center gap-1 rounded-full px-2 text-xs font-medium ring-1',
        state === 'vencida' && 'bg-negative/15 text-negative ring-negative/30',
        state === 'vencendo' && 'bg-warning/15 text-warning ring-warning/30',
        state === 'ok' && 'bg-secondary text-muted-foreground ring-border',
      )}
    >
      {state === 'ok' ? <CalendarClock className="size-3.5" aria-hidden /> : <AlertTriangle className="size-3.5" aria-hidden />}
      {text}
    </span>
  )
}
