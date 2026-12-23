'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { CalendarClock, Search, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FormField } from '@/components/forms/form-field'
import { NativeSelect } from '@/components/forms/native-select'
import { SubmitButton } from '@/components/forms/submit-button'
import { StatusBadge } from '@/components/common/status-badge'
import { MESSAGE_AUDIENCE, MESSAGE_RECURRENCE } from '@/lib/labels'
import { normalizeSearch } from '@/lib/search'
import { cn } from '@/lib/utils'
import { createDispatchAction } from './actions'
import { freeVariableNumbers, previewMessage } from './variables'
import type { DriverOption, TemplateOption } from './queries'

type Audience = keyof typeof MESSAGE_AUDIENCE
type Recurrence = keyof typeof MESSAGE_RECURRENCE

/** Disparo de um modelo aprovado: agora ou programado (uma vez ou recorrente), para motoristas escolhidos ou um grupo. */
export function DispatchForm({ templates, drivers, canBroadcast, configured, presetDriverId, defaultStart }: {
  templates: TemplateOption[]
  drivers: DriverOption[]
  canBroadcast: boolean
  configured: boolean
  presetDriverId?: string
  /** 'AAAA-MM-DDTHH:mm' (Brasília) sugerido para o agendamento. */
  defaultStart: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [title, setTitle] = useState('')
  const [templateId, setTemplateId] = useState(templates.length === 1 ? templates[0].id : '')
  const [values, setValues] = useState<Record<string, string>>({})
  const [audience, setAudience] = useState<Audience>('motoristas')
  const [driverIds, setDriverIds] = useState<string[]>(presetDriverId ? [presetDriverId] : [])
  const [query, setQuery] = useState('')
  const [when, setWhen] = useState<'agora' | 'agendar'>(configured ? 'agora' : 'agendar')
  const [startsAt, setStartsAt] = useState(defaultStart)
  const [recurrence, setRecurrence] = useState<Recurrence>('unica')
  const [until, setUntil] = useState('')

  const template = templates.find((t) => t.id === templateId)
  const free = template ? freeVariableNumbers(template.variables) : []
  const filtered = useMemo(() => {
    const q = normalizeSearch(query)
    const list = q ? drivers.filter((d) => normalizeSearch(d.name).includes(q)) : drivers
    return list.slice(0, 100)
  }, [drivers, query])
  const selected = drivers.filter((d) => driverIds.includes(d.id))

  function toggle(id: string) {
    setDriverIds((ids) => (canBroadcast ? (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]) : ids.includes(id) ? [] : [id]))
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      const r = await createDispatchAction({
        title, template_id: templateId, values, audience, driver_ids: driverIds, when, recurrence, starts_at: startsAt, until,
      })
      if (!r.ok) {
        const fe: Record<string, string | undefined> = {}
        for (const [k, msgs] of Object.entries(r.fieldErrors ?? {})) fe[k.split('.')[0]] = msgs?.[0]
        setErrors(fe)
        toast.error(r.error)
        return
      }
      setErrors({})
      toast.success(r.message)
      router.push(when === 'agora' ? '/mensagens/historico' : '/mensagens/programadas')
      router.refresh()
    })
  }

  if (!templates.length) return null

  return (
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1fr_20rem] lg:items-start" noValidate>
      <div className="grid gap-4">
        <Card><CardContent className="grid gap-4">
          <h2 className="text-base font-semibold">Mensagem</h2>
          <FormField id="template" label="Modelo aprovado" required error={errors.template_id}
            hint={template?.notice ? `Este modelo ainda não pode ser enviado: ${template.notice}. Dá para programar, mas o envio falha se não for aprovado até a data.` : undefined}>
            <NativeSelect value={templateId} onChange={(e) => {
              setTemplateId(e.target.value)
              setValues({})
              const t = templates.find((x) => x.id === e.target.value)
              if (t && !title.trim()) setTitle(t.label)
            }}>
              <option value="" disabled>Escolha o modelo…</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.notice ? `${t.label} (${t.notice})` : t.label}</option>)}
            </NativeSelect>
          </FormField>
          {free.map((n) => (
            <FormField key={n} id={`livre-${n}`} label={`Texto da variável {{${n}}}`} required error={errors.values}>
              <Input value={values[String(n)] ?? ''} maxLength={500}
                onChange={(e) => setValues((v) => ({ ...v, [String(n)]: e.target.value }))} />
            </FormField>
          ))}
          <FormField id="title" label="Título do disparo (uso interno)" required error={errors.title}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Ex.: Lembrete semanal de pagamento" />
          </FormField>
        </CardContent></Card>

        <Card><CardContent className="grid gap-4">
          <h2 className="text-base font-semibold">Destinatários</h2>
          {canBroadcast && (
            <FormField id="audience" label="Enviar para" required>
              <NativeSelect value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
                {(Object.keys(MESSAGE_AUDIENCE) as Audience[]).map((a) => <option key={a} value={a}>{MESSAGE_AUDIENCE[a]}</option>)}
              </NativeSelect>
            </FormField>
          )}
          {audience === 'motoristas' ? (
            <div className="grid gap-2">
              <Label htmlFor="driver-search">{canBroadcast ? 'Motoristas' : 'Motorista'}</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input id="driver-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar pelo nome" className="pl-9" />
              </div>
              {selected.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {selected.length === 1 ? `Selecionado: ${selected[0].name}` : `${selected.length} motoristas selecionados`}
                </p>
              )}
              <ul className="max-h-72 overflow-y-auto rounded-lg border border-border" aria-label="Motoristas">
                {filtered.map((d) => {
                  const unavailable = d.optOut || !d.hasPhone
                  const checked = driverIds.includes(d.id)
                  return (
                    <li key={d.id} className="border-b border-border last:border-0">
                      <label className={cn('flex min-h-11 items-center gap-3 px-3 py-2 text-sm', unavailable ? 'opacity-60' : 'cursor-pointer hover:bg-secondary/60')}>
                        <input type={canBroadcast ? 'checkbox' : 'radio'} name="driver" className="size-4 accent-[var(--signal)]"
                          checked={checked} disabled={unavailable && !checked} onChange={() => toggle(d.id)} />
                        <span className="min-w-0 flex-1 truncate">{d.name}</span>
                        {d.optOut && <StatusBadge label="Não recebe" tone="neutral" />}
                        {!d.hasPhone && <StatusBadge label="Sem telefone" tone="neutral" />}
                        {d.status !== 'ativo' && !d.optOut && d.hasPhone && <StatusBadge label={d.status === 'inativo' ? 'Inativo' : 'Em análise'} tone="neutral" />}
                      </label>
                    </li>
                  )
                })}
                {!filtered.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nenhum motorista encontrado.</li>}
              </ul>
              {errors.driver_ids && <p role="alert" className="text-xs text-negative">{errors.driver_ids}</p>}
            </div>
          ) : (
            <p className="rounded-lg bg-secondary p-3 text-xs text-muted-foreground">
              A lista é calculada no momento de cada envio. Motoristas bloqueados, sem telefone ou que pediram para não receber
              mensagens ficam de fora e aparecem no histórico como falha, com o motivo.
            </p>
          )}
        </CardContent></Card>

        <Card><CardContent className="grid gap-4">
          <h2 className="text-base font-semibold">Quando enviar</h2>
          <div role="radiogroup" aria-label="Quando enviar" className="grid gap-2 sm:grid-cols-2">
            <label className={cn('flex min-h-11 items-center gap-3 rounded-lg border p-3 text-sm', when === 'agora' ? 'border-signal' : 'border-border', !configured && 'opacity-60')}>
              <input type="radio" name="when" value="agora" className="size-4 accent-[var(--signal)]" checked={when === 'agora'}
                disabled={!configured} onChange={() => setWhen('agora')} />
              <span><Send className="mr-1 inline size-4 text-signal" aria-hidden /> Enviar agora</span>
            </label>
            <label className={cn('flex min-h-11 items-center gap-3 rounded-lg border p-3 text-sm', when === 'agendar' ? 'border-signal' : 'border-border')}>
              <input type="radio" name="when" value="agendar" className="size-4 accent-[var(--signal)]" checked={when === 'agendar'} onChange={() => setWhen('agendar')} />
              <span><CalendarClock className="mr-1 inline size-4 text-signal" aria-hidden /> Programar</span>
            </label>
          </div>
          {!configured && (
            <p className="text-xs text-warning">O WhatsApp não está configurado: só é possível programar. Nada é enviado até a configuração.</p>
          )}
          {when === 'agendar' && (
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField id="starts_at" label="Primeiro envio" required error={errors.starts_at}>
                <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
              </FormField>
              <FormField id="recurrence" label="Repetir">
                <NativeSelect value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)}>
                  {(Object.keys(MESSAGE_RECURRENCE) as Recurrence[]).map((r) => <option key={r} value={r}>{MESSAGE_RECURRENCE[r]}</option>)}
                </NativeSelect>
              </FormField>
              {recurrence !== 'unica' && (
                <FormField id="until" label="Repetir até (opcional)" error={errors.until}>
                  <Input type="date" value={until} min={startsAt.slice(0, 10)} onChange={(e) => setUntil(e.target.value)} />
                </FormField>
              )}
            </div>
          )}
        </CardContent></Card>
      </div>

      <div className="grid gap-4 lg:sticky lg:top-20">
        <Card><CardContent className="grid gap-2">
          <p className="text-sm font-semibold">Prévia</p>
          <p className="rounded-lg rounded-tl-none bg-secondary p-3 text-sm whitespace-pre-wrap">
            {template ? previewMessage(template.body, template.variables, values) : <span className="text-muted-foreground">Escolha um modelo.</span>}
          </p>
          <p className="text-xs text-muted-foreground">
            Os dados de cada motorista (nome, parcela, placa...) são preenchidos no momento do envio. Envie apenas a quem autorizou
            receber mensagens da empresa; quem responder SAIR deixa de receber.
          </p>
        </CardContent></Card>
        <SubmitButton pending={pending} pendingLabel={when === 'agora' ? 'Enviando…' : 'Programando…'}>
          {when === 'agora' ? <><Send /> Enviar agora</> : <><CalendarClock /> Programar envio</>}
        </SubmitButton>
      </div>
    </form>
  )
}
