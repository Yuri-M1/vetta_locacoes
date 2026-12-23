'use client'

import { useEffect, useState } from 'react'
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SubmitButton } from '@/components/forms/submit-button'
import { cn } from '@/lib/utils'

type Step<T> = { title: string; fields: readonly (keyof T)[] }

type StepFormProps<T extends FieldValues> = {
  form: UseFormReturn<T, unknown, unknown>
  steps: readonly Step<T>[]
  onSubmit: () => void
  pending: boolean
  submitLabel: string
  /** Na edição, as etapas podem ser acessadas livremente. */
  freeNavigation?: boolean
  children: (stepIndex: number) => React.ReactNode
}

/**
 * Formulário em etapas: valida os campos da etapa atual antes de avançar.
 * Erros do servidor levam automaticamente à etapa do primeiro campo com problema.
 */
export function StepForm<T extends FieldValues>({ form, steps, onSubmit, pending, submitLabel, freeNavigation, children }: StepFormProps<T>) {
  const [step, setStep] = useState(0)
  const last = step === steps.length - 1
  const errors = form.formState.errors
  const stepHasError = (i: number) => steps[i].fields.some((f) => f in errors)

  async function next() {
    const ok = await form.trigger(steps[step].fields as unknown as Path<T>[], { shouldFocus: true })
    if (ok) {
      setStep((s) => Math.min(s + 1, steps.length - 1))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!last) {
      void next()
      return
    }
    void form.trigger().then((ok) => {
      if (ok) onSubmit()
      else {
        const firstWithError = steps.findIndex((_, i) => stepHasError(i))
        if (firstWithError >= 0) setStep(firstWithError)
      }
    })
  }

  // Campo com erro revalida a cada alteração (mesmo sem ter perdido o foco), para a mensagem
  // sumir enquanto a pessoa digita — e não no toque em "Continuar", o que deslocaria o botão.
  useEffect(() => {
    const sub = form.watch((_values, { name }) => {
      if (name && form.getFieldState(name as Path<T>).error) void form.trigger(name as Path<T>)
    })
    return () => sub.unsubscribe()
  }, [form])

  // Erro vindo do servidor em outra etapa: mostra a etapa do primeiro campo com problema.
  const errorKey = Object.keys(errors).sort().join(',')
  useEffect(() => {
    if (!errorKey) return
    const fields = errorKey.split(',')
    const inCurrent = steps[step].fields.some((f) => fields.includes(String(f)))
    const target = steps.findIndex((st) => st.fields.some((f) => fields.includes(String(f))))
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!inCurrent && target >= 0) setStep(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorKey])

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-5">
      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label="Etapas">
        {steps.map((s, i) => {
          const reachable = freeNavigation || i <= step
          return (
            <li key={s.title}>
              <button
                type="button"
                disabled={!reachable}
                onClick={() => reachable && setStep(i)}
                aria-current={i === step ? 'step' : undefined}
                className="grid w-full gap-1.5 text-left disabled:cursor-default"
              >
                <span className={cn('h-1 rounded-full bg-secondary', i <= step && 'bg-signal', stepHasError(i) && 'bg-negative')} />
                <span className={cn('truncate text-[0.7rem] font-medium text-muted-foreground', i === step && 'text-foreground')}>
                  <span className="font-mono">{i + 1}.</span> <span className="hidden sm:inline">{s.title}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      <div>
        <p className="font-mono text-[0.68rem] tracking-[0.2em] text-signal uppercase">Etapa {step + 1} de {steps.length}</p>
        <h2 className="mt-1 mb-4 text-lg">{steps[step].title}</h2>
        <div className="grid gap-4 sm:grid-cols-2">{children(step)}</div>
      </div>

      <div className="sticky bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-20 -mx-1 grid grid-cols-2 gap-2 rounded-xl bg-asphalt/95 p-1 backdrop-blur lg:bottom-4 lg:flex lg:justify-end">
        <Button type="button" variant="outline" size="lg" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || pending}>
          <ChevronLeft /> Voltar
        </Button>
        {last ? (
          <SubmitButton pending={pending} size="lg">{submitLabel}</SubmitButton>
        ) : (
          <Button type="submit" size="lg">Continuar <ChevronRight /></Button>
        )}
        {!last && freeNavigation && (
          <Button type="button" variant="ghost" size="lg" className="col-span-2" disabled={pending} onClick={() => { void form.trigger().then((ok) => ok && onSubmit()) }}>
            Salvar agora
          </Button>
        )}
      </div>
    </form>
  )
}
