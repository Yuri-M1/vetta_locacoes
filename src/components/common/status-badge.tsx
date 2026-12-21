import { TONE_CLASSES, type Tone } from '@/lib/labels'
import { cn } from '@/lib/utils'

export function StatusBadge({ label, tone, className }: { label: string; tone: Tone; className?: string }) {
  return (
    <span className={cn('inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold ring-1', TONE_CLASSES[tone], className)}>
      {label}
    </span>
  )
}
