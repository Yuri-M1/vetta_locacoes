'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { FormField } from '@/components/forms/form-field'
import { FormSection } from '@/components/forms/form-section'
import { MaskedInput } from '@/components/forms/masked-input'
import { NativeSelect } from '@/components/forms/native-select'
import { SubmitButton } from '@/components/forms/submit-button'
import { applyFieldErrors } from '@/lib/forms'
import { maskMoneyInput } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { MAINTENANCE_KINDS } from '@/lib/labels'
import { plannedMaintenanceSchema, type PlannedMaintenanceData, type PlannedMaintenanceInput } from '@/schemas/maintenance'
import { savePlannedMaintenanceAction } from './records-actions'

type Props = {
  plannedId?: string
  defaults: PlannedMaintenanceInput
  options: {
    vehicles: { id: string; plate: string; brand: string; model: string; odometer_km: number }[]
    categories: { id: string; name: string; kind: 'preventiva' | 'corretiva'; active: boolean }[]
  }
}

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 7)

/** Manutenção futura: fica na previsão de despesas até ser realizada. */
export function PlannedMaintenanceForm({ plannedId, defaults, options }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const form = useForm<PlannedMaintenanceInput, unknown, PlannedMaintenanceData>({
    resolver: zodResolver(plannedMaintenanceSchema), defaultValues: defaults, mode: 'onBlur',
  })
  const { register, control, setValue, formState: { errors } } = form
  const err = (k: keyof PlannedMaintenanceInput) => errors[k]?.message
  const vehicleId = useWatch({ control, name: 'vehicle_id' })
  const vehicle = options.vehicles.find((v) => v.id === vehicleId)

  const onSubmit = form.handleSubmit(() =>
    startTransition(async () => {
      const result = await savePlannedMaintenanceAction(plannedId ?? null, form.getValues())
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      router.push(`/manutencao/previstas/${plannedId ?? result.data?.id ?? ''}`)
      router.refresh()
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormSection title="Manutenção prevista" description="Ex.: troca de óleo daqui a 2 meses. O custo estimado entra na previsão de despesas e de lucro do mês. Quando o serviço for feito, registre a realização a partir desta previsão.">
        <FormField id="vehicle_id" label="Veículo" required error={err('vehicle_id')} hint={plannedId ? 'O veículo não pode ser trocado.' : undefined}>
          <NativeSelect {...register('vehicle_id')}>
            {!plannedId && <option value="">Selecione</option>}
            {options.vehicles.filter((v) => !plannedId || v.id === defaults.vehicle_id).map((v) => <option key={v.id} value={v.id}>{formatPlate(v.plate)} · {v.brand} {v.model}</option>)}
          </NativeSelect>
        </FormField>
        <FormField id="category_id" label="Categoria" required error={err('category_id')}>
          <NativeSelect {...register('category_id', {
            onChange: (e) => {
              const c = options.categories.find((x) => x.id === e.target.value)
              if (c) setValue('kind', c.kind, { shouldDirty: true })
              if (c && !form.getValues('description')) setValue('description', c.name, { shouldDirty: true })
            },
          })}>
            <option value="">Selecione</option>
            {options.categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.active ? '' : ' (inativa)'}</option>)}
          </NativeSelect>
        </FormField>
        <FormField id="kind" label="Tipo" required error={err('kind')}>
          <NativeSelect {...register('kind')}>
            {Object.entries(MAINTENANCE_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </FormField>
        <FormField id="planned_date" label="Data prevista" required error={err('planned_date')}>
          <Input type="date" {...register('planned_date')} />
        </FormField>
        <FormField id="description" label="Descrição" required error={err('description')} className="sm:col-span-2">
          <Textarea rows={2} maxLength={500} {...register('description')} />
        </FormField>
        <FormField id="estimated_amount" label="Custo estimado (R$)" error={err('estimated_amount')} hint="Usado na previsão de despesas.">
          <MaskedInput mask={maskMoneyInput} inputMode="decimal" {...register('estimated_amount')} />
        </FormField>
        <FormField id="planned_km" label="Quilometragem prevista (km)" error={err('planned_km')}
          hint={vehicle ? `Atual do veículo: ${vehicle.odometer_km.toLocaleString('pt-BR')} km.` : undefined}>
          <MaskedInput mask={digits} inputMode="numeric" {...register('planned_km')} />
        </FormField>
        <FormField id="supplier" label="Oficina / fornecedor" error={err('supplier')}>
          <Input maxLength={150} {...register('supplier')} />
        </FormField>
        <FormField id="notes" label="Observações" error={err('notes')} className="sm:col-span-2">
          <Textarea rows={3} maxLength={2000} {...register('notes')} />
        </FormField>
      </FormSection>
      <div className="flex justify-end">
        <SubmitButton pending={pending}>{plannedId ? 'Salvar alterações' : 'Registrar manutenção prevista'}</SubmitButton>
      </div>
    </form>
  )
}
