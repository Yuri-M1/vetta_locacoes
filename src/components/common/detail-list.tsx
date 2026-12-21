import { cn } from '@/lib/utils'

export type DetailItem = { label: string; value: React.ReactNode; wide?: boolean; mono?: boolean }

/** Lista de dados "rótulo: valor" em grade responsiva. */
export function DetailList({ items, className }: { items: DetailItem[]; className?: string }) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3', className)}>
      {items.map((item) => (
        <div key={item.label} className={cn('min-w-0', item.wide && 'sm:col-span-2 lg:col-span-3')}>
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className={cn('mt-0.5 break-words text-sm', item.mono && 'font-mono tabular')}>
            {item.value === null || item.value === undefined || item.value === '' ? <span className="text-muted-foreground">—</span> : item.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
