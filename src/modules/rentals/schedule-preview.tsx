'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { formatBRL } from '@/lib/br/money'
import { formatDate } from '@/lib/br/date'
import { previewScheduleAction, type SchedulePreview as Preview } from './actions'

type Params = {
  start_date: string
  expected_end_date: string
  first_due_date: string
  billing_period: string
  rent_amount: string
  fee_amount: string
  discount_amount: string
}

/** Prévia das parcelas: o cálculo é feito pelo banco (mesma função da geração oficial). */
export function SchedulePreview(params: Params) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const key = JSON.stringify(params)

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      setLoading(true)
      const result = await previewScheduleAction(JSON.parse(key))
      if (cancelled) return
      setLoading(false)
      if (result.ok) {
        setPreview(result.data ?? null)
        setMessage(null)
      } else {
        setPreview(null)
        setMessage(result.error)
      }
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [key])

  const rows = preview?.rows ?? []
  const visible = showAll || rows.length <= 6 ? rows : [...rows.slice(0, 3), ...rows.slice(-2)]

  return (
    <section className="grid gap-3 rounded-xl border border-border p-4 sm:col-span-2" aria-live="polite" aria-label="Prévia das parcelas">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-signal">Parcelas previstas</h3>
        {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Calculando" />}
      </div>
      {message && <p className="text-sm text-muted-foreground">{message}</p>}
      {preview && (
        <>
          <p className="text-sm">
            <span className="font-semibold">{rows.length} {rows.length === 1 ? 'parcela' : 'parcelas'}</span> · total contratado{' '}
            <span className="font-mono font-semibold">{formatBRL(preview.total)}</span>
          </p>
          <ul className="grid gap-1 text-sm">
            {visible.map((r, i) => (
              <li key={r.seq} className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-3 border-b border-border/60 py-1.5 last:border-0">
                {!showAll && rows.length > 6 && i === 3 && (
                  <span className="col-span-3 pb-1 text-center text-xs text-muted-foreground">… {rows.length - 5} parcelas …</span>
                )}
                <span className="font-mono text-xs text-muted-foreground">{String(r.seq).padStart(2, '0')}</span>
                <span className="min-w-0">
                  <span className="block">Vence {formatDate(r.due_date)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDate(r.period_start)} a {formatDate(r.period_end)}
                    {r.days < r.period_days && ` · proporcional ${r.days}/${r.period_days} dias`}
                  </span>
                </span>
                <span className="font-mono">{formatBRL(r.total_amount)}</span>
              </li>
            ))}
          </ul>
          {rows.length > 6 && (
            <button type="button" className="justify-self-start text-sm text-signal hover:underline" onClick={() => setShowAll((s) => !s)}>
              {showAll ? 'Mostrar resumo' : 'Ver todas as parcelas'}
            </button>
          )}
          <p className="text-xs text-muted-foreground">As parcelas são geradas na ativação da locação. A caução é controlada à parte e não entra no aluguel.</p>
        </>
      )}
    </section>
  )
}
