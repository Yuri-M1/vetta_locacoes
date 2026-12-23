'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/forms/native-select'
import { cn } from '@/lib/utils'
import { finishInspectionAction, saveInspectionAction } from '@/modules/inspections/actions'
import {
  ACCESSORIES, CHECKLIST_ITEMS, CONDITIONS, FUEL_LEVELS, REQUIRED_PHOTOS, PHOTO_LABELS,
  type Checklist, type ChecklistKey, type InspectionCondition, type InspectionKind,
} from '@/modules/inspections/config'

export type EditorValues = {
  performedAt: string
  odometer: string
  fuel: string
  condition: InspectionCondition | ''
  checklist: Checklist
  accessories: string[]
  notes: string
}

/** Registro da vistoria em rascunho. Salvar grava; Concluir salva e pede ao banco a conclusão. */
export function InspectionEditor({ id, kind, initial, photoKinds, deliveryOdometer, maxDateTime, photos }: {
  id: string
  photos: React.ReactNode
  kind: InspectionKind
  initial: EditorValues
  photoKinds: string[]
  deliveryOdometer: number | null
  maxDateTime: string
}) {
  const router = useRouter()
  const [v, setV] = useState<EditorValues>(initial)
  const [saved, setSaved] = useState(JSON.stringify(initial))
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({})
  const [pending, startTransition] = useTransition()
  const dirty = JSON.stringify(v) !== saved

  // Avisa antes de sair com alterações não salvas (as fotos já ficam gravadas ao enviar).
  useEffect(() => {
    if (!dirty) return
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [dirty])

  const set = <K extends keyof EditorValues>(key: K, value: EditorValues[K]) => setV((s) => ({ ...s, [key]: value }))
  const setItem = (key: ChecklistKey, patch: Partial<{ status: 'ok' | 'avaria'; note: string }>) =>
    setV((s) => {
      const current = s.checklist[key] ?? { status: 'ok' as const }
      const next = { ...current, ...patch }
      if (next.status === 'ok') delete next.note
      return { ...s, checklist: { ...s.checklist, [key]: next } }
    })

  const pendencies = useMemo(() => {
    const list: string[] = []
    if (!v.odometer) list.push('Quilometragem')
    if (v.fuel === '') list.push('Nível de combustível')
    if (!v.condition) list.push('Condições gerais')
    const unchecked = CHECKLIST_ITEMS.filter((c) => !v.checklist[c.key]).length
    if (unchecked) list.push(`${unchecked} ${unchecked === 1 ? 'item' : 'itens'} do checklist`)
    const missing = REQUIRED_PHOTOS.filter((k) => !photoKinds.includes(k))
    if (missing.length) list.push(`Fotos: ${missing.map((k) => PHOTO_LABELS[k].toLowerCase()).join(', ')}`)
    if (CHECKLIST_ITEMS.some((c) => v.checklist[c.key]?.status === 'avaria') && !photoKinds.includes('avaria')) list.push('Foto dos detalhes das avarias')
    return list
  }, [v, photoKinds])

  async function save(): Promise<boolean> {
    const r = await saveInspectionAction(id, {
      performedAt: v.performedAt,
      odometer: v.odometer === '' ? null : v.odometer,
      fuel: v.fuel === '' ? null : v.fuel,
      condition: v.condition || null,
      checklist: v.checklist,
      accessories: v.accessories,
      notes: v.notes,
    })
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {})
      toast.error(r.error)
      return false
    }
    setErrors({})
    setSaved(JSON.stringify(v))
    return true
  }

  function onSave() {
    startTransition(async () => {
      if (await save()) {
        toast.success('Vistoria salva.')
        router.refresh()
      }
    })
  }

  function onFinish() {
    startTransition(async () => {
      if (!(await save())) return
      const r = await finishInspectionAction(id)
      if (!r.ok) return void toast.error(r.error)
      toast.success(r.message)
      router.refresh()
    })
  }

  const err = (k: string) => errors[k]?.[0]

  return (
    <div className="grid gap-5">
      <Section n={1} title="Dados da vistoria">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="performedAt" label="Data e hora" error={err('performedAt')}>
            <Input id="performedAt" type="datetime-local" value={v.performedAt} max={maxDateTime} onChange={(e) => set('performedAt', e.target.value)} />
          </Field>
          <Field id="odometer" label="Quilometragem (km)" error={err('odometer')}
            hint={kind === 'devolucao' && deliveryOdometer != null ? `Na entrega: ${new Intl.NumberFormat('pt-BR').format(deliveryOdometer)} km` : 'Confira no painel do veículo.'}>
            <Input id="odometer" inputMode="numeric" value={v.odometer} onChange={(e) => set('odometer', e.target.value.replace(/\D/g, '').slice(0, 7))} />
          </Field>
          <Field id="fuel" label="Nível de combustível" error={err('fuel')}>
            <NativeSelect id="fuel" value={v.fuel} onChange={(e) => set('fuel', e.target.value)}>
              <option value="">Selecione</option>
              {FUEL_LEVELS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </NativeSelect>
          </Field>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">Condições gerais</legend>
            <div className="grid grid-cols-4 gap-1.5">
              {(Object.entries(CONDITIONS) as [InspectionCondition, string][]).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={v.condition === value} onClick={() => set('condition', value)}
                  className={cn('min-h-11 rounded-lg px-1 text-sm ring-1 transition-colors md:min-h-9',
                    v.condition === value ? 'bg-signal font-semibold text-background ring-signal' : 'bg-input/30 ring-input hover:bg-secondary')}>
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </Section>

      <Section n={2} title="Fotos" description="Siga a ordem ao redor do veículo. Cada foto é gravada assim que enviada.">
        {photos}
      </Section>

      <Section n={3} title="Checklist" description="Marque cada item. Para avarias, descreva e fotografe os detalhes.">
        <ul className="grid gap-2">
          {CHECKLIST_ITEMS.map((item) => {
            const entry = v.checklist[item.key]
            return (
              <li key={item.key} className="grid gap-2 rounded-lg bg-secondary/40 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium" id={`ck-${item.key}`}>{item.label}</span>
                  <div className="grid grid-cols-2 gap-1.5" role="group" aria-labelledby={`ck-${item.key}`}>
                    {(['ok', 'avaria'] as const).map((s) => (
                      <button key={s} type="button" aria-pressed={entry?.status === s} onClick={() => setItem(item.key, { status: s })}
                        className={cn('min-h-10 min-w-20 rounded-lg px-2 text-xs font-semibold ring-1 transition-colors',
                          entry?.status === s
                            ? s === 'ok' ? 'bg-positive/20 text-positive ring-positive/50' : 'bg-negative/20 text-negative ring-negative/50'
                            : 'ring-input hover:bg-secondary')}>
                        {s === 'ok' ? 'OK' : 'Avaria'}
                      </button>
                    ))}
                  </div>
                </div>
                {entry?.status === 'avaria' && (
                  <Input aria-label={`Descrição da avaria: ${item.label}`} placeholder="Descreva a avaria" maxLength={300}
                    value={entry.note ?? ''} onChange={(e) => setItem(item.key, { note: e.target.value })} />
                )}
              </li>
            )
          })}
        </ul>
        <Button type="button" variant="ghost" size="sm" className="justify-self-start"
          onClick={() => setV((s) => ({ ...s, checklist: Object.fromEntries(CHECKLIST_ITEMS.map((c) => [c.key, s.checklist[c.key] ?? { status: 'ok' }])) }))}>
          Marcar os demais como OK
        </Button>
      </Section>

      <Section n={4} title={kind === 'entrega' ? 'Acessórios entregues' : 'Acessórios devolvidos'}>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ACCESSORIES.map((a) => {
            const on = v.accessories.includes(a.key)
            return (
              <li key={a.key}>
                <button type="button" aria-pressed={on}
                  onClick={() => set('accessories', on ? v.accessories.filter((x) => x !== a.key) : [...v.accessories, a.key])}
                  className={cn('flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm ring-1 transition-colors',
                    on ? 'bg-signal/15 ring-signal/60' : 'ring-input hover:bg-secondary')}>
                  <CheckCircle2 className={cn('size-4 shrink-0', on ? 'text-signal' : 'text-muted-foreground/40')} aria-hidden />
                  {a.label}
                </button>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section n={5} title="Observações">
        <Field id="notes" label="Observações gerais (opcional)" error={err('notes')}>
          <Textarea id="notes" rows={4} maxLength={4000} value={v.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </Section>

      <section aria-label="Concluir vistoria" className="grid gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
        {pendencies.length > 0 ? (
          <div className="flex gap-2 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <div>
              <p className="font-medium">Falta para concluir:</p>
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">{pendencies.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-positive"><CheckCircle2 className="size-4" aria-hidden /> Tudo pronto para concluir.</p>
        )}
        <p className="text-xs text-muted-foreground">Depois de concluída, a vistoria não pode ser alterada (só cancelada por administrador ou gerente).</p>
        <div className="grid gap-2 sm:flex">
          <Button type="button" variant="outline" disabled={pending || !dirty} onClick={onSave}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />} {dirty ? 'Salvar' : 'Salvo'}
          </Button>
          <Button type="button" disabled={pending || pendencies.length > 0} onClick={onFinish}>
            {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Concluir vistoria
          </Button>
        </div>
      </section>
    </div>
  )
}

function Section({ n, title, description, children }: { n: number; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`sec-${n}`} className="grid gap-3">
      <div>
        <h2 id={`sec-${n}`} className="flex items-center gap-2 text-base font-semibold">
          <span className="flex size-6 items-center justify-center rounded-full bg-signal/15 font-mono text-xs text-signal" aria-hidden>{n}</span>
          {title}
        </h2>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  )
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-negative">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

