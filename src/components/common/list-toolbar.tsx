'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Loader2, Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export type FilterOption = { value: string; label: string }

/** Busca e filtros sincronizados com a URL (compartilháveis e preservados ao voltar). */
export function ListToolbar({ placeholder, filterParam = 'situacao', filters, searchable = true, allLabel = 'Todos' }: {
  placeholder: string
  filterParam?: string
  filters: FilterOption[]
  searchable?: boolean
  /** Rótulo do botão que limpa o filtro. */
  allLabel?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [pending, startTransition] = useTransition()
  const [q, setQ] = useState(params.get('q') ?? '')
  const active = params.get(filterParam) ?? ''
  const first = useRef(true)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function navigate(next: Record<string, string | null>) {
    // Parte da URL atual (não do render anterior) para não desfazer um filtro recém-aplicado.
    const sp = new URLSearchParams(window.location.search)
    for (const [k, v] of Object.entries(next)) {
      if (v) sp.set(k, v)
      else sp.delete(k)
    }
    sp.delete('pagina')
    startTransition(() => router.replace(`${pathname}${sp.size ? `?${sp}` : ''}`, { scroll: false }))
  }

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    timer.current = setTimeout(() => navigate({ q: q.trim() || null }), 350)
    return () => clearTimeout(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  return (
    <div className="mb-4 grid gap-3">
      {searchable && <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="pr-10 pl-9"
          enterKeyHint="search"
        />
        <span className="absolute top-1/2 right-3 -translate-y-1/2">
          {pending ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Buscando" />
          ) : q ? (
            <button type="button" onClick={() => setQ('')} aria-label="Limpar busca" className="flex text-muted-foreground"><X className="size-4" /></button>
          ) : null}
        </span>
      </div>}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0" role="group" aria-label={searchable ? 'Filtros' : placeholder}>
        {[{ value: '', label: allLabel }, ...filters].map((f) => (
          <button
            key={f.value || 'todos'}
            type="button"
            aria-pressed={active === f.value}
            onClick={() => {
              // Aplica junto a busca ainda pendente (digitada há menos de 350 ms).
              clearTimeout(timer.current)
              navigate({ [filterParam]: f.value || null, q: q.trim() || null })
            }}
            className={cn(
              'h-9 shrink-0 rounded-full px-4 text-sm font-medium ring-1 ring-border transition-colors',
              active === f.value ? 'bg-signal text-primary-foreground ring-signal' : 'bg-secondary text-foreground/80 hover:text-foreground',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
    </div>
  )
}
