'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { useForm, useWatch, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { FormField } from '@/components/forms/form-field'
import { MaskedInput } from '@/components/forms/masked-input'
import { NativeSelect } from '@/components/forms/native-select'
import { StepForm } from '@/components/forms/step-form'
import { applyFieldErrors } from '@/lib/forms'
import { addDaysISO } from '@/lib/br/cnh'
import { formatCpf } from '@/lib/br/cpf'
import { maskMoneyInput } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { BILLING_PERIODS, PAYMENT_METHODS } from '@/lib/labels'
import { lastFirstDueDate, recurrenceLabel } from '@/lib/rentals'
import {
  ACTIVE_RENTAL_STEPS, activeRentalEditSchema, RENTAL_STEPS, rentalSchema, type RentalData, type RentalFormInput, type RentalInput,
} from '@/schemas/rentals'
import { createRentalAction, updateActiveRentalAction, updateRentalAction } from './actions'
import { ActiveEditPreview } from './active-edit-preview'
import { SchedulePreview } from './schedule-preview'
import { CONTRACT_KINDS, CONTRACT_KIND_KEYS } from '@/modules/contracts/template'

export type RentalOptions = {
  drivers: { id: string; full_name: string; cpf: string; status: string; cnh_expiry_date: string; busy: boolean }[]
  vehicles: { id: string; brand: string; model: string; plate: string; color: string; odometer_km: number }[]
}

const TERMS = [
  { label: '30 dias', days: 30 },
  { label: '90 dias', days: 90 },
  { label: '6 meses', days: 182 },
  { label: '1 ano', days: 365 },
]

export function RentalForm({ rentalId, defaults, options, canConcurrent, today, active = false }: {
  rentalId?: string
  defaults: RentalInput
  options: RentalOptions
  canConcurrent: boolean
  today: string
  /** Locação já ativa ou suspensa: motivo obrigatório, veículo só por "Trocar veículo" e prévia do efeito nas parcelas. */
  active?: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const resolver = (active ? zodResolver(activeRentalEditSchema) : zodResolver(rentalSchema)) as unknown as Resolver<RentalFormInput, unknown, RentalData>
  const form = useForm<RentalFormInput, unknown, RentalData>({ resolver, defaultValues: active ? { ...defaults, edit_reason: '' } : defaults, mode: 'onTouched' })
  const { register, setValue, getValues, formState: { errors } } = form
  const err = (k: keyof RentalFormInput) => errors[k]?.message as string | undefined
  const w = useWatch({ control: form.control })
  const driver = options.drivers.find((d) => d.id === w.driver_id)

  function submit() {
    startTransition(async () => {
      const values = getValues()
      const result = rentalId
        ? active ? await updateActiveRentalAction(rentalId, values) : await updateRentalAction(rentalId, values)
        : await createRentalAction(values)
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      router.push(`/locacoes/${rentalId ?? (result.data as { id: string }).id}`)
    })
  }

  // Mantém o primeiro vencimento dentro do primeiro período quando início/periodicidade mudam.
  function keepFirstDue() {
    const { start_date, first_due_date, billing_period } = getValues()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start_date)) return
    const last = lastFirstDueDate(start_date, billing_period as 'semanal' | 'mensal')
    if (!first_due_date || first_due_date <= start_date || first_due_date > last) setValue('first_due_date', last)
  }

  return (
    <StepForm form={form} steps={active ? ACTIVE_RENTAL_STEPS : RENTAL_STEPS} onSubmit={submit} pending={pending} submitLabel={rentalId ? 'Salvar alterações' : 'Cadastrar locação'} freeNavigation={Boolean(rentalId)}>
      {(step) => (
        <>
          {step === 0 && (
            <>
              <FormField id="driver_id" label="Motorista" required error={err('driver_id')} className="sm:col-span-2"
                hint={options.drivers.length === 0 ? 'Nenhum motorista ativo ou em análise. Cadastre um motorista primeiro.' : 'Apenas motoristas ativos ou em análise. A ativação exige cadastro ativo e CNH válida.'}>
                <NativeSelect {...register('driver_id')}>
                  <option value="">Selecione</option>
                  {options.drivers.map((d) => (
                    <option key={d.id} value={d.id} disabled={d.busy && !canConcurrent}>
                      {d.full_name} · {formatCpf(d.cpf)}
                      {d.status === 'em_analise' ? ' (em análise)' : ''}
                      {d.cnh_expiry_date < today ? ' (CNH vencida)' : ''}
                      {d.busy ? ' (já tem locação)' : ''}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              {active ? (
                <FormField id="vehicle_id_view" label="Veículo" className="sm:col-span-2" hint='Para trocar o veículo, use "Mais ações > Trocar veículo" na locação (registra a km de devolução e de entrega).'>
                  <Input readOnly value={(() => {
                    const v = options.vehicles.find((x) => x.id === w.vehicle_id)
                    return v ? `${v.brand} ${v.model} · ${formatPlate(v.plate)} · ${v.color}` : ''
                  })()} />
                </FormField>
              ) : (
                <FormField id="vehicle_id" label="Veículo" required error={err('vehicle_id')} className="sm:col-span-2"
                  hint={options.vehicles.length === 0 ? 'Nenhum veículo disponível no momento.' : 'Apenas veículos disponíveis e sem outra locação em aberto.'}>
                  <NativeSelect {...register('vehicle_id')}>
                    <option value="">Selecione</option>
                    {options.vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.brand} {v.model} · {formatPlate(v.plate)} · {v.color} · {v.odometer_km.toLocaleString('pt-BR')} km
                      </option>
                    ))}
                  </NativeSelect>
                </FormField>
              )}
              {canConcurrent && driver?.busy && (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-warning/50 px-3 has-checked:border-signal sm:col-span-2">
                  <input type="checkbox" className="size-5 accent-[var(--rt-signal)]" {...register('allow_concurrent')} />
                  <span className="text-sm">Autorizo uma segunda locação simultânea para este motorista (administrador)</span>
                </label>
              )}
            </>
          )}

          {step === 1 && (
            <>
              <FormField id="start_date" label="Início" required error={err('start_date')}>
                <Input type="date" {...register('start_date', { onChange: keepFirstDue })} />
              </FormField>
              <FormField id="expected_end_date" label="Término previsto" required error={err('expected_end_date')}>
                <Input type="date" {...register('expected_end_date')} />
              </FormField>
              <div className="flex flex-wrap gap-2 sm:col-span-2" role="group" aria-label="Prazo rápido">
                {TERMS.map((t) => (
                  <button key={t.days} type="button"
                    className="h-9 rounded-full bg-secondary px-4 text-sm ring-1 ring-border hover:text-signal"
                    onClick={() => w.start_date && setValue('expected_end_date', addDaysISO(w.start_date, t.days), { shouldValidate: true, shouldDirty: true })}>
                    {t.label}
                  </button>
                ))}
              </div>
              <FormField id="billing_period" label="Periodicidade" required error={err('billing_period')}>
                <NativeSelect {...register('billing_period', { onChange: keepFirstDue })}>
                  {Object.entries(BILLING_PERIODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </NativeSelect>
              </FormField>
              <FormField id="rent_amount" label={`Aluguel ${w.billing_period === 'mensal' ? 'mensal' : 'semanal'} (R$)`} required error={err('rent_amount')}>
                <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('rent_amount')} />
              </FormField>
              <FormField id="first_due_date" label="Primeiro vencimento" required error={err('first_due_date')}
                hint={`${recurrenceLabel(w.billing_period as 'semanal' | 'mensal', w.first_due_date)}. O motorista paga depois de usar: o padrão é o fim do primeiro período. Uma data anterior cobra os dias até ela de forma proporcional.`}>
                <Input type="date" {...register('first_due_date')} />
              </FormField>
              <FormField id="payment_method" label="Forma de pagamento" error={err('payment_method')}>
                <NativeSelect {...register('payment_method')}>
                  <option value="">Não definida</option>
                  {Object.entries(PAYMENT_METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </NativeSelect>
              </FormField>
              <FormField id="fee_amount" label="Taxas adicionais por período (R$)" error={err('fee_amount')}>
                <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('fee_amount')} />
              </FormField>
              <FormField id="fee_description" label="Descrição das taxas" error={err('fee_description')} hint="Ex.: rastreador, seguro adicional.">
                <Input {...register('fee_description')} />
              </FormField>
              <FormField id="discount_amount" label="Desconto por período (R$)" error={err('discount_amount')}>
                <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('discount_amount')} />
              </FormField>
              <FormField id="deposit_amount" label="Caução (R$)" error={err('deposit_amount')} hint="Controlada à parte; não é receita de aluguel.">
                <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('deposit_amount')} />
              </FormField>
              {active && rentalId ? <ActiveEditPreview rentalId={rentalId} values={w as Record<string, unknown>} /> : <SchedulePreview
                start_date={w.start_date ?? ''}
                expected_end_date={w.expected_end_date ?? ''}
                first_due_date={w.first_due_date ?? ''}
                billing_period={w.billing_period ?? 'semanal'}
                rent_amount={w.rent_amount ?? ''}
                fee_amount={w.fee_amount ?? ''}
                discount_amount={w.discount_amount ?? ''}
              />}
            </>
          )}

          {step === 2 && (
            <>
              <FormField id="contract_kind" label="Modelo de contrato" error={err('contract_kind')} className="sm:col-span-2"
                hint="Locação + compra: ao fim do prazo o veículo passa a ser do motorista. Pode ser trocado ao gerar o contrato.">
                <NativeSelect {...register('contract_kind')}>
                  {CONTRACT_KIND_KEYS.map((k) => <option key={k} value={k}>{CONTRACT_KINDS[k].label}</option>)}
                </NativeSelect>
              </FormField>
              <FormField id="km_limit" label={`Franquia de km por ${w.billing_period === 'mensal' ? 'mês' : 'semana'}`} error={err('km_limit')} hint="Em branco: sem limite.">
                <Input inputMode="numeric" placeholder="Ex.: 1.500" {...register('km_limit')} />
              </FormField>
              <FormField id="excess_km_fee" label="Valor por km excedente (R$)" error={err('excess_km_fee')}>
                <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('excess_km_fee')} />
              </FormField>
              <FormField id="late_fine_percent" label="Multa por atraso (%)" error={err('late_fine_percent')} hint="Sobre o saldo devido. Em branco: não contratada.">
                <Input inputMode="decimal" placeholder="Ex.: 2,00" {...register('late_fine_percent')} />
              </FormField>
              <FormField id="late_interest_percent" label="Juros de mora (% ao mês)" error={err('late_interest_percent')} hint="Calculados por dia de atraso. Em branco: não contratados.">
                <Input inputMode="decimal" placeholder="Ex.: 1,00" {...register('late_interest_percent')} />
              </FormField>
              <FormField id="maintenance_policy" label="Política de manutenção" error={err('maintenance_policy')} className="sm:col-span-2"
                hint="Ex.: preventivas por conta da locadora; avarias por mau uso por conta do motorista.">
                <Textarea rows={2} {...register('maintenance_policy')} />
              </FormField>
              <FormField id="fuel_policy" label="Política de combustível" error={err('fuel_policy')} className="sm:col-span-2" hint="Ex.: devolver com o mesmo nível da entrega.">
                <Textarea rows={2} {...register('fuel_policy')} />
              </FormField>
              <FormField id="insurance_terms" label="Condições de seguro" error={err('insurance_terms')} className="sm:col-span-2" hint="Ex.: franquia de R$ 3.000,00 por sinistro.">
                <Textarea rows={2} {...register('insurance_terms')} />
              </FormField>
              <FormField id="notes" label="Observações" error={err('notes')} className="sm:col-span-2">
                <Textarea rows={3} {...register('notes')} />
              </FormField>
              {active && (
                <FormField id="edit_reason" label="Motivo da alteração" required error={err('edit_reason')} className="sm:col-span-2"
                  hint="Fica no histórico da locação junto com o que mudou.">
                  <Textarea rows={2} maxLength={300} placeholder="Ex.: valor renegociado com o motorista" {...register('edit_reason')} />
                </FormField>
              )}
            </>
          )}
        </>
      )}
    </StepForm>
  )
}
