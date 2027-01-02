'use client'

import { useRef, useState, useTransition } from 'react'
import { Controller, useForm, useWatch, type Control, type UseFormRegisterReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, FileText, Paperclip, X } from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { FormField } from '@/components/forms/form-field'
import { MaskedInput } from '@/components/forms/masked-input'
import { StepForm } from '@/components/forms/step-form'
import { createClient } from '@/lib/supabase/client'
import { applyFieldErrors } from '@/lib/forms'
import { formatCpf } from '@/lib/br/cpf'
import { maskPhone } from '@/lib/br/phone'
import { formatBytes, processFile, UnsupportedFileError } from '@/lib/media/process-file'
import { LEAD_APP_EXPERIENCE, LEAD_APPS, type LeadFileKind } from '@/lib/labels'
import { cn } from '@/lib/utils'
import {
  DRIVER_LEAD_STEPS, driverLeadFormSchema, LEAD_FILE_LIMITS, LEAD_MAX_FILE_BYTES,
  type DriverLeadFormData, type DriverLeadFormInput, type LeadFileMeta,
} from '@/schemas/driver-leads'
import { consentText } from './format'
import { finishDriverLeadAction, startDriverLeadAction, type LeadUpload } from './public-actions'

type FileField = 'files_comprovante_residencia' | 'files_cnh' | 'files_prints_app' | 'files_selfie_documento'
const FILE_FIELDS: Record<FileField, LeadFileKind> = {
  files_comprovante_residencia: 'comprovante_residencia',
  files_cnh: 'cnh',
  files_prints_app: 'prints_app',
  files_selfie_documento: 'selfie_documento',
}

const EMPTY: DriverLeadFormInput = {
  full_name: '', rg: '', cpf: '', whatsapp: '', email: '', instagram: '',
  home_address: '', parking_same_as_home: false, parking_address: '',
  km_per_day: '', work_start: '', work_end: '', apps: [], app_experience: '', black_category: '', private_rides: '',
  has_garage: '', model_interest: '', can_afford: '', other_occupation: '', other_occupation_detail: '', ev_experience: '',
  ref1_name: '', ref1_phone: '', ref1_relation: '', ref2_name: '', ref2_phone: '', ref2_relation: '',
  consent: false, website: '',
  files_comprovante_residencia: [], files_cnh: [], files_prints_app: [], files_selfie_documento: [],
}

/** Envio em andamento: se a conexão cair depois de criado o cadastro, a nova tentativa continua dele. */
type Started = { leadId: string; submitToken: string; uploads: (LeadUpload & { blob: Blob; mime: string; done: boolean })[] }

export function DriverLeadForm({ code, companyName, vehicleLabel, utm }: {
  code: string
  companyName: string
  vehicleLabel: string
  utm: Record<string, string>
}) {
  const [pending, startTransition] = useTransition()
  const [progress, setProgress] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const started = useRef<Started | null>(null)
  const form = useForm<DriverLeadFormInput, unknown, DriverLeadFormData>({
    resolver: zodResolver(driverLeadFormSchema),
    defaultValues: { ...EMPTY, model_interest: vehicleLabel },
    mode: 'onTouched',
  })
  const { register, setValue, getValues, control, formState: { errors } } = form
  const err = (k: keyof DriverLeadFormInput) => errors[k]?.message as string | undefined
  const sameAddress = useWatch({ control, name: 'parking_same_as_home' })
  const otherOccupation = useWatch({ control, name: 'other_occupation' })

  async function prepareFiles(values: DriverLeadFormInput) {
    const out: { kind: LeadFileKind; blob: Blob; mime: LeadFileMeta['mime_type'] }[] = []
    for (const [field, kind] of Object.entries(FILE_FIELDS) as [FileField, LeadFileKind][]) {
      for (const file of values[field]) {
        const processed = await processFile(file, true)
        if (processed.main.size > LEAD_MAX_FILE_BYTES) throw new UnsupportedFileError(`O arquivo ${file.name} passa de 10 MB.`)
        out.push({ kind, blob: processed.main, mime: processed.mimeType })
      }
    }
    return out
  }

  function submit() {
    startTransition(async () => {
      try {
        const values = getValues()
        if (!started.current) {
          setProgress('Preparando os documentos…')
          const files = await prepareFiles(values)
          const data = Object.fromEntries(Object.entries(values).filter(([k]) => !k.startsWith('files_')))
          setProgress('Enviando o cadastro…')
          const result = await startDriverLeadAction(code, data, files.map((f) => ({ kind: f.kind, mime_type: f.mime, size_bytes: f.blob.size })), utm)
          if (!result.ok) {
            applyFieldErrors(result, form.setError)
            toast.error(result.error)
            return
          }
          const { leadId, submitToken, uploads } = result.data!
          started.current = {
            leadId,
            submitToken,
            uploads: uploads.map((u, i) => ({ ...u, blob: files[i].blob, mime: files[i].mime, done: false })),
          }
        }

        const s = started.current
        const bucket = createClient().storage.from('driver-leads')
        const total = s.uploads.length
        for (const [i, u] of s.uploads.entries()) {
          if (u.done) continue
          setProgress(`Enviando os documentos (${i + 1} de ${total})…`)
          const { error } = await bucket.uploadToSignedUrl(u.path, u.token, u.blob, { contentType: u.mime })
          if (error && !/exists|duplicate/i.test(error.message)) throw new Error(error.message)
          u.done = true
        }

        setProgress('Concluindo…')
        const finished = await finishDriverLeadAction({ leadId: s.leadId, submitToken: s.submitToken, paths: s.uploads.map((u) => u.path) })
        if (!finished.ok) {
          toast.error(finished.error)
          return
        }
        setSentTo(values.email.trim().toLowerCase())
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } catch (e) {
        toast.error(e instanceof UnsupportedFileError ? e.message : 'Falha no envio. Verifique a conexão e toque em “Enviar cadastro” de novo.')
      } finally {
        setProgress(null)
      }
    })
  }

  if (sentTo) {
    return (
      <div className="grid justify-items-center gap-3 py-6 text-center" data-testid="lead-success">
        <CheckCircle2 className="size-12 text-positive" aria-hidden />
        <h2 className="text-xl">Cadastro enviado!</h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          A {companyName} vai analisar os seus dados e documentos e falar com você por e-mail ou WhatsApp.
          Enviamos uma confirmação para <strong className="text-foreground">{sentTo}</strong>.
        </p>
      </div>
    )
  }

  return (
    <StepForm form={form} steps={DRIVER_LEAD_STEPS} onSubmit={submit} pending={pending} submitLabel="Enviar cadastro">
      {(step) => (
        <>
          {step === 0 && (
            <>
              <FormField id="full_name" label="Nome completo" required error={err('full_name')} className="sm:col-span-2">
                <Input autoComplete="name" autoCapitalize="words" {...register('full_name')} />
              </FormField>
              <FormField id="rg" label="RG" required error={err('rg')}>
                <Input inputMode="numeric" {...register('rg')} />
              </FormField>
              <FormField id="cpf" label="CPF" required error={err('cpf')}>
                <MaskedInput mask={formatCpf} inputMode="numeric" placeholder="000.000.000-00" {...register('cpf')} />
              </FormField>
              <FormField id="whatsapp" label="Nº para contato (WhatsApp)" required error={err('whatsapp')}>
                <MaskedInput mask={maskPhone} type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(11) 98765-4321" {...register('whatsapp')} />
              </FormField>
              <FormField id="email" label="E-mail" required error={err('email')}>
                <Input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" {...register('email')} />
              </FormField>
              <FormField id="instagram" label="@ do seu Instagram" error={err('instagram')} hint="Opcional." className="sm:col-span-2">
                <Input autoCapitalize="none" placeholder="@seuperfil" {...register('instagram')} />
              </FormField>
            </>
          )}

          {step === 1 && (
            <>
              <FormField id="home_address" label="Endereço de moradia" required error={err('home_address')} className="sm:col-span-2"
                hint="Rua, número, bairro e cidade.">
                <Textarea rows={2} autoComplete="street-address" {...register('home_address', {
                  onChange: (e) => { if (getValues('parking_same_as_home')) setValue('parking_address', e.target.value) },
                })} />
              </FormField>
              <label className="flex items-center gap-3 text-sm sm:col-span-2">
                <input type="checkbox" className="size-5 accent-[var(--rt-signal)]" {...register('parking_same_as_home', {
                  onChange: (e) => setValue('parking_address', e.target.checked ? getValues('home_address') : '', { shouldValidate: e.target.checked }),
                })} />
                O carro dorme no mesmo endereço de moradia
              </label>
              <FormField id="parking_address" label="Endereço de pernoite do carro" required error={err('parking_address')} className="sm:col-span-2">
                <Textarea rows={2} readOnly={sameAddress} className={cn(sameAddress && 'opacity-60')} {...register('parking_address')} />
              </FormField>
              <FilePicker control={control} name="files_comprovante_residencia" label="Comprovante de residência" required
                hint="Foto ou PDF de uma conta recente (água, luz, internet…)." error={err('files_comprovante_residencia')} />
            </>
          )}

          {step === 2 && (
            <>
              <FormField id="km_per_day" label="KMs rodados por dia (média)" required error={err('km_per_day')}>
                <Input inputMode="numeric" placeholder="Ex.: 250" {...register('km_per_day')} />
              </FormField>
              <div className="grid gap-1.5">
                <span className="text-sm text-foreground/90">Horário de trabalho<span className="text-signal" aria-hidden> *</span></span>
                <div className="flex items-center gap-2">
                  <Input type="time" aria-label="Início" aria-invalid={Boolean(errors.work_start) || undefined} {...register('work_start')} />
                  <span className="text-sm text-muted-foreground">até</span>
                  <Input type="time" aria-label="Fim" aria-invalid={Boolean(errors.work_end) || undefined} {...register('work_end')} />
                </div>
                {(errors.work_start || errors.work_end) && (
                  <p role="alert" className="text-xs text-negative">{err('work_start') ?? err('work_end')}</p>
                )}
              </div>
              <Choice label="Em quais aplicativos você roda?" error={err('apps')} className="sm:col-span-2">
                {Object.entries(LEAD_APPS).map(([v, l]) => (
                  <Pill key={v} type="checkbox" value={v} label={l} reg={register('apps')} />
                ))}
              </Choice>
              <Choice label="Há quanto tempo você roda por aplicativo?" error={err('app_experience')} className="sm:col-span-2">
                {Object.entries(LEAD_APP_EXPERIENCE).map(([v, l]) => (
                  <Pill key={v} type="radio" value={v} label={l} reg={register('app_experience')} />
                ))}
              </Choice>
              <YesNo label="Categoria Black?" error={err('black_category')} reg={register('black_category')} />
              <YesNo label="Faz corridas particulares?" error={err('private_rides')} reg={register('private_rides')} />
              <YesNo label="Possui garagem?" error={err('has_garage')} reg={register('has_garage')} />
              <YesNo label="Consegue arcar com o caução e o aluguel?" error={err('can_afford')} reg={register('can_afford')} />
              <YesNo label="Experiência com carro elétrico?" error={err('ev_experience')} reg={register('ev_experience')} />
              <YesNo label="Possui outra atividade profissional além de motorista de app?" error={err('other_occupation')} reg={register('other_occupation')} />
              {otherOccupation === 'sim' && (
                <FormField id="other_occupation_detail" label="Qual atividade?" required error={err('other_occupation_detail')} className="sm:col-span-2">
                  <Input {...register('other_occupation_detail')} />
                </FormField>
              )}
              <FormField id="model_interest" label="Qual modelo de interesse?" required error={err('model_interest')} className="sm:col-span-2">
                <Input {...register('model_interest')} />
              </FormField>
            </>
          )}

          {step === 3 && (
            <>
              {([1, 2] as const).map((n) => (
                <fieldset key={n} className="grid gap-3 rounded-xl bg-secondary/40 p-4 sm:col-span-2 sm:grid-cols-2">
                  <legend className="px-1 text-sm font-semibold">Contato de referência {n}</legend>
                  <FormField id={`ref${n}_name`} label="Nome" required error={err(`ref${n}_name`)} className="sm:col-span-2">
                    <Input autoCapitalize="words" {...register(`ref${n}_name`)} />
                  </FormField>
                  <FormField id={`ref${n}_phone`} label="Número" required error={err(`ref${n}_phone`)}>
                    <MaskedInput mask={maskPhone} type="tel" inputMode="tel" placeholder="(11) 98765-4321" {...register(`ref${n}_phone`)} />
                  </FormField>
                  <FormField id={`ref${n}_relation`} label="Parentesco ou relação" error={err(`ref${n}_relation`)}>
                    <Input placeholder="Ex.: mãe, amigo" {...register(`ref${n}_relation`)} />
                  </FormField>
                </fieldset>
              ))}
            </>
          )}

          {step === 4 && (
            <>
              <FilePicker control={control} name="files_cnh" label="CNH" required error={err('files_cnh')}
                hint="Foto da frente e do verso ou o PDF da CNH digital." />
              <FilePicker control={control} name="files_prints_app" label="Prints do aplicativo" error={err('files_prints_app')}
                hint="Opcional: perfil, nota e quantidade de corridas (até 6 imagens)." />
              <FilePicker control={control} name="files_selfie_documento" label="Foto segurando um documento" error={err('files_selfie_documento')}
                hint="Opcional: uma selfie segurando o RG ou a CNH." />
              <div aria-hidden className="absolute -left-[10000px] h-px w-px overflow-hidden">
                <label htmlFor="website">Site</label>
                <input id="website" tabIndex={-1} autoComplete="off" {...register('website')} />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <label htmlFor="consent" className="flex items-start gap-3 text-sm text-foreground/90">
                  <input id="consent" type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--rt-signal)]"
                    aria-invalid={Boolean(errors.consent) || undefined} {...register('consent')} />
                  <span>{consentText(companyName)}</span>
                </label>
                {errors.consent && <p role="alert" className="text-xs text-negative">{err('consent')}</p>}
              </div>
              {progress && <p className="text-sm text-muted-foreground sm:col-span-2" aria-live="polite">{progress}</p>}
            </>
          )}
        </>
      )}
    </StepForm>
  )
}

function Choice({ label, error, className, children }: { label: string; error?: string; className?: string; children: React.ReactNode }) {
  return (
    <fieldset className={cn('grid gap-2', className)} aria-invalid={Boolean(error) || undefined}>
      <legend className="mb-2 text-sm text-foreground/90">{label}<span className="text-signal" aria-hidden> *</span></legend>
      <div className="flex flex-wrap gap-2">{children}</div>
      {error && <p role="alert" className="text-xs text-negative">{error}</p>}
    </fieldset>
  )
}

function Pill({ type, value, label, reg }: { type: 'radio' | 'checkbox'; value: string; label: string; reg: UseFormRegisterReturn }) {
  return (
    <label className="relative inline-flex h-10 cursor-pointer items-center rounded-full px-4 text-sm ring-1 ring-foreground/15 has-[:checked]:bg-signal has-[:checked]:font-semibold has-[:checked]:text-asphalt has-[:checked]:ring-signal has-[:focus-visible]:ring-2">
      <input type={type} value={value} className="sr-only" {...reg} />
      {label}
    </label>
  )
}

function YesNo({ label, error, reg }: { label: string; error?: string; reg: UseFormRegisterReturn }) {
  return (
    <Choice label={label} error={error}>
      <Pill type="radio" value="sim" label="Sim" reg={reg} />
      <Pill type="radio" value="nao" label="Não" reg={reg} />
    </Choice>
  )
}

function FilePicker({ control, name, label, hint, required, error }: {
  control: Control<DriverLeadFormInput, unknown, DriverLeadFormData>
  name: FileField
  label: string
  hint?: string
  required?: boolean
  error?: string
}) {
  const max = LEAD_FILE_LIMITS[FILE_FIELDS[name]]
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => {
        const files = field.value as File[]
        return (
          <div className="grid gap-2 sm:col-span-2" data-testid={`picker-${name}`}>
            <span className="text-sm text-foreground/90">{label}{required && <span className="text-signal" aria-hidden> *</span>}</span>
            {files.length > 0 && (
              <ul className="grid gap-1.5">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-secondary/60 px-3 py-2 text-sm">
                    <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(f.size)}</span>
                    <button type="button" className="shrink-0 rounded p-1 hover:bg-secondary" aria-label={`Remover ${f.name}`}
                      onClick={() => field.onChange(files.filter((_, j) => j !== i))}>
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {files.length < max && (
              <button type="button" onClick={() => inputRef.current?.click()} aria-describedby={error ? `${name}-error` : undefined}
                className={cn('flex h-12 items-center justify-center gap-2 rounded-lg border border-dashed border-foreground/25 text-sm hover:bg-secondary/50',
                  error && 'border-negative')}>
                <Paperclip className="size-4" aria-hidden /> {files.length ? 'Adicionar outro arquivo' : 'Escolher foto ou PDF'}
              </button>
            )}
            <input ref={inputRef} type="file" hidden accept="image/*,application/pdf" multiple={max > 1} aria-label={label}
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? [])
                e.target.value = ''
                const tooBig = picked.find((f) => f.size > 40 * 1024 * 1024)
                if (tooBig) toast.error(`O arquivo ${tooBig.name} é grande demais.`)
                const next = [...files, ...picked.filter((f) => f !== tooBig)].slice(0, max)
                field.onChange(next)
                field.onBlur()
              }} />
            {error ? <p id={`${name}-error`} role="alert" className="text-xs text-negative">{error}</p>
              : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
          </div>
        )
      }}
    />
  )
}
