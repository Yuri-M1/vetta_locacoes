import Link from 'next/link'
import { cn } from '@/lib/utils'

const TONES = {
  default: 'text-foreground',
  positive: 'text-positive',
  negative: 'text-negative',
  warning: 'text-warning',
  signal: 'text-signal',
} as const

/** Indicador numérico (valor já formatado). */
export function StatCard({ label, value, detail, tone = 'default', href, className }: {
  label: string
  value: string
  detail?: string
  tone?: keyof typeof TONES
  href?: string
  className?: string
}) {
  const body = (
    <>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn('font-mono text-base font-semibold tracking-tight whitespace-nowrap tabular-nums sm:text-xl sm:tracking-normal', TONES[tone])}>{value}</span>
      {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
    </>
  )
  const cls = cn('flex h-full flex-col gap-1 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10', href && 'transition-colors hover:bg-secondary', className)
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>
}

/** Linha "rótulo ........ valor" para demonstrativos. */
export function AmountRow({ label, value, strong, muted, indent }: { label: string; value: string; strong?: boolean; muted?: boolean; indent?: boolean }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-1.5 text-sm', strong && 'border-t border-border pt-2.5 font-semibold', muted && 'text-muted-foreground', indent && 'pl-4 text-xs')}>
      <span className="min-w-0">{label}</span>
      <span className="font-mono tabular-nums whitespace-nowrap">{value}</span>
    </div>
  )
}
