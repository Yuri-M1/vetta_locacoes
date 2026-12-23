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
import { applyFieldErrors } from '@/lib/forms'
import { maskMoneyInput } from '@/lib/br/money'
import { maskPlate } from '@/lib/br/vehicle'
import { ACQUISITION_TYPES, FUEL_TYPES, VEHICLE_STATUS, type VehicleBaseKind } from '@/lib/labels'
import type { VehicleTypeOption } from '@/modules/vehicle-types/types'
import { VEHICLE_STEPS, vehicleSchema, type VehicleData, type VehicleInput } from '@/schemas/vehicles'
import { createVehicleAction, updateVehicleAction } from './actions'

/** Situações escolhidas à mão. "Locado" é definido apenas pelas locações (Fase 3). */
/** Exemplos dos campos conforme a categoria base do tipo escolhido. */
const EXAMPLES: Record<VehicleBaseKind, { brand: string; model: string; version: string; engine: string }> = {
  carro: { brand: 'Chevrolet', model: 'Onix', version: '1.0 Turbo LT', engine: '1.0 turbo' },
  moto: { brand: 'Honda', model: 'CG 160', version: 'Fan', engine: '160 cc' },
  utilitario: { brand: 'Fiat', model: 'Fiorino', version: 'Endurance 1.4', engine: '1.4' },
  caminhao: { brand: 'Hyundai', model: 'HR', version: '2.5 TCI', engine: '2.5 diesel' },
}

const MANUAL_STATUS = (Object.keys(VEHICLE_STATUS) as (keyof typeof VEHICLE_STATUS)[]).filter((s) => s !== 'locado')

export function VehicleForm({ vehicleId, defaults, types }: { vehicleId?: string; defaults: VehicleInput; types: VehicleTypeOption[] }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const form = useForm<VehicleInput, unknown, VehicleData>({ resolver: zodResolver(vehicleSchema), defaultValues: defaults, mode: 'onTouched' })
  const { register, formState: { errors } } = form
  const err = (k: keyof VehicleInput) => errors[k]?.message as string | undefined
  const hasInsurance = useWatch({ control: form.control, name: 'has_insurance' })
  const isRented = defaults.status === 'locado'
  const typeId = useWatch({ control: form.control, name: 'vehicle_type_id' })
  const ex = EXAMPLES[types.find((t) => t.id === typeId)?.base_kind ?? 'carro']

  function submit() {
    startTransition(async () => {
      const values = form.getValues()
      const result = vehicleId ? await updateVehicleAction(vehicleId, values) : await createVehicleAction(values)
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      if (vehicleId) router.push(`/veiculos/${vehicleId}`)
      else router.push(`/veiculos/${(result.data as { id: string }).id}?aba=fotos`)
    })
  }

  return (
    <StepForm form={form} steps={VEHICLE_STEPS} onSubmit={submit} pending={pending} submitLabel={vehicleId ? 'Salvar alterações' : 'Cadastrar veículo'} freeNavigation={Boolean(vehicleId)}>
      {(step) => (
        <>
          {step === 0 && (
            <>
              <FormField id="vehicle_type_id" label="Tipo de veículo" required error={err('vehicle_type_id')} className="sm:col-span-2"
                hint="Os tipos são definidos em Configurações > Tipos de veículo.">
                <NativeSelect {...register('vehicle_type_id')}>
                  <option value="">Selecione</option>
                  {types.map((t) => <option key={t.id} value={t.id}>{t.name}{t.active ? '' : ' (inativo)'}</option>)}
                </NativeSelect>
              </FormField>
              <FormField id="brand" label="Marca" required error={err('brand')}>
                <Input autoCapitalize="words" placeholder={`Ex.: ${ex.brand}`} {...register('brand')} />
              </FormField>
              <FormField id="model" label="Modelo" required error={err('model')}>
                <Input autoCapitalize="words" placeholder={`Ex.: ${ex.model}`} {...register('model')} />
              </FormField>
              <FormField id="version" label="Versão" error={err('version')} className="sm:col-span-2">
                <Input placeholder={`Ex.: ${ex.version}`} {...register('version')} />
              </FormField>
              <FormField id="manufacture_year" label="Ano de fabricação" required error={err('manufacture_year')}>
                <Input inputMode="numeric" maxLength={4} {...register('manufacture_year')} />
              </FormField>
              <FormField id="model_year" label="Ano/modelo" required error={err('model_year')}>
                <Input inputMode="numeric" maxLength={4} {...register('model_year')} />
              </FormField>
              <FormField id="plate" label="Placa" required error={err('plate')} hint="Antiga (ABC-1234) ou Mercosul (ABC1D23).">
                <MaskedInput mask={maskPlate} autoCapitalize="characters" autoComplete="off" placeholder="ABC1D23" {...register('plate')} />
              </FormField>
              <FormField id="color" label="Cor" required error={err('color')}>
                <Input autoCapitalize="words" {...register('color')} />
              </FormField>
              <FormField id="renavam" label="Renavam" error={err('renavam')}>
                <Input inputMode="numeric" maxLength={11} {...register('renavam')} />
              </FormField>
              <FormField id="chassis" label="Chassi" error={err('chassis')}>
                <Input autoCapitalize="characters" autoComplete="off" maxLength={17} className="font-mono uppercase" {...register('chassis')} />
              </FormField>
              <FormField id="fuel" label="Combustível" required error={err('fuel')}>
                <NativeSelect {...register('fuel')}>
                  {Object.entries(FUEL_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </NativeSelect>
              </FormField>
              <FormField id="engine" label="Motorização" error={err('engine')}>
                <Input placeholder={`Ex.: ${ex.engine}`} {...register('engine')} />
              </FormField>
              <FormField id="odometer_km" label="Quilometragem atual (km)" error={err('odometer_km')}>
                <Input inputMode="numeric" placeholder="0" {...register('odometer_km')} />
              </FormField>
            </>
          )}

          {step === 1 && (
            <>
              <FormField id="licensing_due_date" label="Vencimento do licenciamento" error={err('licensing_due_date')}>
                <Input type="date" {...register('licensing_due_date')} />
              </FormField>
              <FormField id="ipva_due_date" label="Vencimento do IPVA" error={err('ipva_due_date')}>
                <Input type="date" {...register('ipva_due_date')} />
              </FormField>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 has-checked:border-signal sm:col-span-2">
                <input type="checkbox" className="size-5 accent-[var(--rt-signal)]" {...register('has_insurance')} />
                <span className="text-sm">Veículo possui seguro</span>
              </label>
              {hasInsurance && (
                <>
                  <FormField id="insurer" label="Seguradora" required error={err('insurer')}>
                    <Input {...register('insurer')} />
                  </FormField>
                  <FormField id="insurance_policy_number" label="Número da apólice" error={err('insurance_policy_number')}>
                    <Input {...register('insurance_policy_number')} />
                  </FormField>
                  <FormField id="insurance_due_date" label="Vencimento do seguro" required error={err('insurance_due_date')}>
                    <Input type="date" {...register('insurance_due_date')} />
                  </FormField>
                </>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <FormField id="acquisition_date" label="Data de aquisição" error={err('acquisition_date')}>
                <Input type="date" {...register('acquisition_date')} />
              </FormField>
              <FormField id="acquisition_value" label="Valor de aquisição (R$)" error={err('acquisition_value')}>
                <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('acquisition_value')} />
              </FormField>
              <FormField id="acquisition_type" label="Forma de aquisição" error={err('acquisition_type')}>
                <NativeSelect {...register('acquisition_type')}>
                  <option value="">Não informada</option>
                  {Object.entries(ACQUISITION_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </NativeSelect>
              </FormField>
              <FormField
                id="status"
                label="Situação"
                required
                error={err('status')}
                hint={isRented ? 'Veículo em locação: a situação muda ao encerrar a locação.' : '“Locado” é definido automaticamente pelas locações.'}
              >
                {isRented ? (
                  <Input id="status" readOnly value={VEHICLE_STATUS.locado.label} />
                ) : (
                  <NativeSelect {...register('status')}>
                    {MANUAL_STATUS.map((v) => <option key={v} value={v}>{VEHICLE_STATUS[v].label}</option>)}
                  </NativeSelect>
                )}
              </FormField>
              <FormField id="acquisition_notes" label="Observações da aquisição" error={err('acquisition_notes')} className="sm:col-span-2" hint="Ex.: financiamento, parcelas, vendedor.">
                <Textarea rows={2} {...register('acquisition_notes')} />
              </FormField>
              <FormField id="notes" label="Observações gerais" error={err('notes')} className="sm:col-span-2">
                <Textarea rows={3} {...register('notes')} />
              </FormField>
            </>
          )}
        </>
      )}
    </StepForm>
  )
}
