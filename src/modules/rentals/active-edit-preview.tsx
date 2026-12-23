'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { formatBRL } from '@/lib/br/money'
import { formatDate } from '@/lib/br/date'
import { previewActiveEditAction, type ActiveEditPlan } from './actions'

/** Prévia da edição de locação em andamento, calculada pelo banco (mesma função que grava). */
export function ActiveEditPreview({ rentalId, values }: { rentalId: string; values: Record<string, unknown> }) {
  const [plan, setPlan] = useState<ActiveEditPlan | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const key = JSON.stringify(values)

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      setLoading(true)
      const result = await previewActiveEditAction(rentalId, JSON.parse(key))
      if (cancelled) return
      setLoading(false)
      if (result.ok) {
        setPlan(result.data ?? null)
        setMessage(null)
      } else {
        setPlan(null)
        setMessage(result.error)
      }
    }, 500)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [key, rentalId])

  return (
    <section className="grid gap-3 rounded-xl border border-border p-4 sm:col-span-2" aria-live="polite" aria-label="Efeito da edição">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-signal">O que muda</h3>
        {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Calculando" />}
      </div>
      {message && <p role="alert" className="text-sm text-negative">{message}</p>}
      {plan && plan.changes.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma alteração até agora.</p>}
      {plan && plan.changes.length > 0 && (
        <>
          <ul className="grid list-disc gap-0.5 pl-5 text-sm">
            {plan.changes.map((c) => <li key={c}>{c}</li>)}
          </ul>
          {plan.schedule_changed ? (
            <div className="grid gap-2 text-sm">
              <p>
                <span className="font-semibold">Parcelas:</span> {plan.kept_paid} com pagamento mantida(s)
                {plan.kept_open > 0 && `, ${plan.kept_open} em aberto mantida(s)`}
                {`, ${plan.removed.length} em aberto refeita(s) (${formatBRL(plan.removed_total)})`}
                {` e ${plan.created.length} nova(s) (${formatBRL(plan.created_total)}).`}
              </p>
              {plan.created.length > 0 && (
                <ul className="grid gap-1">
                  {plan.created.slice(0, 8).map((r) => (
                    <li key={r.period_start} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 border-b border-border/60 py-1.5 last:border-0">
                      <span className="min-w-0">
                        <span className="block">Vence {formatDate(r.due_date)}</span>
                        <span className="block text-xs text-muted-foreground">
                          {formatDate(r.period_start)} a {formatDate(r.period_end)}
                          {r.days < r.period_days && ` · proporcional ${r.days}/${r.period_days} dias`}
                        </span>
                      </span>
                      <span className="font-mono">{formatBRL(r.total)}</span>
                    </li>
                  ))}
                  {plan.created.length > 8 && <li className="text-xs text-muted-foreground">… e mais {plan.created.length - 8} parcela(s).</li>}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">
                Parcelas pagas não mudam. As em aberto sem pagamento são refeitas com as novas condições; as que ficariam iguais são mantidas (inclusive renegociações).
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">As parcelas não mudam.</p>
          )}
        </>
      )}
    </section>
  )
}
