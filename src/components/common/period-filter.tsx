'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/forms/native-select'
import { PERIOD_PRESETS, type Period, type PeriodPreset } from '@/lib/periods'

/** Seleção de período sincronizada com a URL (`periodo`, `de`, `ate`). */
export function PeriodFilter({ period, className, presets }: { period: Period; className?: string; presets?: readonly PeriodPreset[] }) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()
  const [preset, setPreset] = useState<string>(period.preset)
  const [from, setFrom] = useState(period.from)
  const [to, setTo] = useState(period.to)

  function go(next: Record<string, string | null>) {
    const sp = new URLSearchParams(window.location.search)
    for (const [k, v] of Object.entries(next)) {
      if (v) sp.set(k, v)
      else sp.delete(k)
    }
    sp.delete('pagina')
    startTransition(() => router.replace(`${pathname}?${sp}`, { scroll: false }))
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid min-w-44 flex-1 gap-1.5 sm:flex-none">
          <Label htmlFor="periodo">Período</Label>
          <NativeSelect
            id="periodo"
            value={preset}
            onChange={(e) => {
              setPreset(e.target.value)
              if (e.target.value !== 'personalizado') go({ periodo: e.target.value, de: null, ate: null })
            }}
          >
            {PERIOD_PRESETS.filter((p) => !presets || presets.includes(p.value)).map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </NativeSelect>
        </div>
        {preset === 'personalizado' && (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="periodo-de">De</Label>
              <Input id="periodo-de" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="periodo-ate">Até</Label>
              <Input id="periodo-ate" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </div>
            <Button type="button" variant="outline" disabled={!from || !to || to < from} onClick={() => go({ periodo: 'personalizado', de: from, ate: to })}>
              Aplicar
            </Button>
          </>
        )}
        {pending && <Loader2 className="mb-3 size-4 animate-spin text-muted-foreground" aria-label="Carregando" />}
      </div>
    </div>
  )
}
