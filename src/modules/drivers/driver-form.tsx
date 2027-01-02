'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { FormField } from '@/components/forms/form-field'
import { MaskedInput } from '@/components/forms/masked-input'
import { NativeSelect } from '@/components/forms/native-select'
import { StepForm } from '@/components/forms/step-form'
import { useCepAutofill } from '@/hooks/use-cep-autofill'
import { applyFieldErrors } from '@/lib/forms'
import { formatCep, UFS } from '@/lib/br/cep'
import { CNH_CATEGORIES } from '@/lib/br/cnh'
import { formatCpf, onlyDigits } from '@/lib/br/cpf'
import { maskPhone } from '@/lib/br/phone'
import { DRIVER_APPS, DRIVER_STATUS, MARITAL_STATUS } from '@/lib/labels'
import { DRIVER_STEPS, driverSchema, type DriverData, type DriverInput } from '@/schemas/drivers'
import { createDriverAction, updateDriverAction } from './actions'

export function DriverForm({ driverId, defaults, leadId }: { driverId?: string; defaults: DriverInput; leadId?: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const form = useForm<DriverInput, unknown, DriverData>({ resolver: zodResolver(driverSchema), defaultValues: defaults, mode: 'onTouched' })
  const { register, formState: { errors } } = form
  const err = (k: keyof DriverInput) => errors[k]?.message as string | undefined
  const status = useWatch({ control: form.control, name: 'status' })
  const fillAddress = useCepAutofill(form, {
    street: 'address_street', district: 'address_district', city: 'address_city', state: 'address_state', number: 'address_number',
  })

  function submit() {
    startTransition(async () => {
      const values = form.getValues()
      const result = driverId ? await updateDriverAction(driverId, values) : await createDriverAction(values, leadId)
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      if (driverId) router.push(`/motoristas/${driverId}`)
      else router.push(`/motoristas/${(result.data as { id: string }).id}?aba=documentos`)
    })
  }

  return (
    <StepForm form={form} steps={DRIVER_STEPS} onSubmit={submit} pending={pending} submitLabel={driverId ? 'Salvar alterações' : 'Cadastrar motorista'} freeNavigation={Boolean(driverId)}>
      {(step) => (
        <>
          {step === 0 && (
            <>
              <FormField id="full_name" label="Nome completo" required error={err('full_name')} className="sm:col-span-2">
                <Input autoComplete="off" autoCapitalize="words" {...register('full_name')} />
              </FormField>
              <FormField id="cpf" label="CPF" required error={err('cpf')}>
                <MaskedInput mask={formatCpf} inputMode="numeric" placeholder="000.000.000-00" {...register('cpf')} />
              </FormField>
              <FormField id="birth_date" label="Data de nascimento" required error={err('birth_date')}>
                <Input type="date" {...register('birth_date')} />
              </FormField>
              <FormField id="rg" label="RG" error={err('rg')}>
                <Input {...register('rg')} />
              </FormField>
              <FormField id="rg_issuer" label="Órgão emissor" error={err('rg_issuer')} hint="Ex.: SSP/SP">
                <Input autoCapitalize="characters" {...register('rg_issuer')} />
              </FormField>
              <FormField id="marital_status" label="Estado civil" error={err('marital_status')}>
                <NativeSelect {...register('marital_status')}>
                  <option value="">Não informado</option>
                  {Object.entries(MARITAL_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </NativeSelect>
              </FormField>
            </>
          )}

          {step === 1 && (
            <>
              <FormField id="mobile_phone" label="Celular" required error={err('mobile_phone')}>
                <MaskedInput mask={maskPhone} type="tel" inputMode="tel" placeholder="(00) 00000-0000" {...register('mobile_phone')} />
              </FormField>
              <FormField id="whatsapp" label="WhatsApp" error={err('whatsapp')} hint="Deixe em branco se for o mesmo celular.">
                <MaskedInput mask={maskPhone} type="tel" inputMode="tel" placeholder="(00) 00000-0000" {...register('whatsapp')} />
              </FormField>
              <FormField id="email" label="E-mail" error={err('email')} className="sm:col-span-2">
                <Input type="email" inputMode="email" autoCapitalize="none" {...register('email')} />
              </FormField>
              <FormField id="address_zip" label="CEP" error={err('address_zip')} hint="Preenche o endereço automaticamente.">
                <MaskedInput mask={formatCep} inputMode="numeric" placeholder="00000-000"
                  {...register('address_zip', { onChange: (e) => { if (onlyDigits(e.target.value).length === 8) void fillAddress(e.target.value) } })} />
              </FormField>
              <FormField id="address_street" label="Logradouro" error={err('address_street')}>
                <Input {...register('address_street')} />
              </FormField>
              <FormField id="address_number" label="Número" error={err('address_number')}>
                <Input {...register('address_number')} />
              </FormField>
              <FormField id="address_complement" label="Complemento" error={err('address_complement')}>
                <Input {...register('address_complement')} />
              </FormField>
              <FormField id="address_district" label="Bairro" error={err('address_district')}>
                <Input {...register('address_district')} />
              </FormField>
              <FormField id="address_city" label="Cidade" error={err('address_city')}>
                <Input {...register('address_city')} />
              </FormField>
              <FormField id="address_state" label="UF" error={err('address_state')}>
                <NativeSelect {...register('address_state')}>
                  <option value="">Selecione</option>
                  {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                </NativeSelect>
              </FormField>
            </>
          )}

          {step === 2 && (
            <>
              <FormField id="cnh_number" label="Número da CNH (registro)" required error={err('cnh_number')}>
                <Input inputMode="numeric" maxLength={11} {...register('cnh_number')} />
              </FormField>
              <FormField id="cnh_category" label="Categoria" required error={err('cnh_category')}>
                <NativeSelect {...register('cnh_category')}>
                  {CNH_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </NativeSelect>
              </FormField>
              <FormField id="cnh_expiry_date" label="Validade" required error={err('cnh_expiry_date')}>
                <Input type="date" {...register('cnh_expiry_date')} />
              </FormField>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 self-end rounded-lg border border-border px-3 has-checked:border-signal">
                <input type="checkbox" className="size-5 accent-[var(--rt-signal)]" {...register('cnh_ear')} />
                <span className="text-sm">CNH com EAR (exerce atividade remunerada)</span>
              </label>
            </>
          )}

          {step === 3 && (
            <>
              <fieldset className="grid gap-2 sm:col-span-2">
                <legend className="mb-1.5 text-sm">Aplicativos utilizados</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {Object.entries(DRIVER_APPS).map(([v, l]) => (
                    <label key={v} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 has-checked:border-signal">
                      <input type="checkbox" value={v} className="size-5 accent-[var(--rt-signal)]" {...register('apps')} />
                      <span className="text-sm">{l}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <FormField id="experience_years" label="Experiência como motorista (anos)" error={err('experience_years')}>
                <Input inputMode="numeric" {...register('experience_years')} />
              </FormField>
              <FormField id="status" label="Situação cadastral" required error={err('status')}>
                <NativeSelect {...register('status')}>
                  {Object.entries(DRIVER_STATUS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
                </NativeSelect>
              </FormField>
              {status === 'bloqueado' && (
                <FormField id="status_reason" label="Motivo do bloqueio" required error={err('status_reason')} className="sm:col-span-2">
                  <Input {...register('status_reason')} />
                </FormField>
              )}
              <FormField id="notes" label="Observações" error={err('notes')} className="sm:col-span-2">
                <Textarea rows={3} {...register('notes')} />
              </FormField>
            </>
          )}
        </>
      )}
    </StepForm>
  )
}
