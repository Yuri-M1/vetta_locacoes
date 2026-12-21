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
import { formatDate } from '@/lib/br/date'
import { formatBRL, maskMoneyInput, parseBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { MAINTENANCE_KINDS, PAYMENT_METHODS } from '@/lib/labels'
import { maintenanceRecordSchema, type MaintenanceRecordData, type MaintenanceRecordInput } from '@/schemas/maintenance'
import { createMaintenanceAction, updateMaintenanceAction } from './records-actions'

type Props = {
  recordId?: string
  defaults: MaintenanceRecordInput
  options: {
    vehicles: { id: string; plate: string; brand: string; model: string; odometer_km: number }[]
    categories: { id: string; name: string; kind: 'preventiva' | 'corretiva'; active: boolean }[]
    rentalsByVehicle: Record<string, { id: string; label: string; start: string; end: string | null }[]>
  }
  today: string
  /** Manutenção prevista que este registro realiza (vínculo definido só na criação). */
  planned?: { id: string; number: number; description: string; planned_date: string; estimated_amount: number }
}

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 7)

export function MaintenanceForm({ recordId, defaults, options, today, planned }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const form = useForm<MaintenanceRecordInput, unknown, MaintenanceRecordData>({
    resolver: zodResolver(maintenanceRecordSchema), defaultValues: defaults, mode: 'onBlur',
  })
  const { register, control, setValue, formState: { errors } } = form
  const err = (k: keyof MaintenanceRecordInput) => errors[k]?.message
  const [vehicleId, status, labor, parts, serviceDate] = useWatch({ control, name: ['vehicle_id', 'payment_status', 'labor_amount', 'parts_amount', 'service_date'] })
  const vehicle = options.vehicles.find((v) => v.id === vehicleId)
  // Locações em que o veículo estava com o motorista na data do serviço aparecem primeiro.
  const rentals = [...(options.rentalsByVehicle[vehicleId] ?? [])].sort((a, b) => {
    const inA = a.start <= serviceDate && (!a.end || a.end >= serviceDate) ? 0 : 1
    const inB = b.start <= serviceDate && (!b.end || b.end >= serviceDate) ? 0 : 1
    return inA - inB || b.start.localeCompare(a.start)
  })
  const total = (parseBRL(labor ?? '') ?? 0) + (parseBRL(parts ?? '') ?? 0)

  const onSubmit = form.handleSubmit(() =>
    startTransition(async () => {
      const values = form.getValues()
      const result = recordId ? await updateMaintenanceAction(recordId, values) : await createMaintenanceAction(values)
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      const id = recordId ?? (result.data as { id: string } | undefined)?.id
      router.push(id ? `/manutencao/${id}` : '/manutencao')
      router.refresh()
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <input type="hidden" {...register('planned_maintenance_id')} />
      {planned && (
        <p className="rounded-xl bg-info/10 px-4 py-3 text-sm" data-testid="planned-notice">
          Realizando a manutenção prevista nº {planned.number} ({planned.description}, prevista para {formatDate(planned.planned_date)}
          {Number(planned.estimated_amount) ? `, estimativa ${formatBRL(planned.estimated_amount)}` : ''}). Ao salvar, ela sai da previsão de despesas.
        </p>
      )}
      <FormSection title="Serviço">
        <FormField id="vehicle_id" label="Veículo" required error={err('vehicle_id')} hint={recordId ? 'O veículo não pode ser trocado depois do registro.' : undefined}>
          <NativeSelect {...register('vehicle_id', { onChange: () => setValue('rental_id', '') })}>
            {!recordId && <option value="">Selecione</option>}
            {options.vehicles.filter((v) => !recordId || v.id === defaults.vehicle_id).map((v) => <option key={v.id} value={v.id}>{formatPlate(v.plate)} · {v.brand} {v.model}</option>)}
          </NativeSelect>
        </FormField>
        <FormField id="category_id" label="Categoria" required error={err('category_id')}>
          <NativeSelect {...register('category_id', {
            onChange: (e) => {
              const c = options.categories.find((x) => x.id === e.target.value)
              if (c) setValue('kind', c.kind, { shouldDirty: true })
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
        <FormField id="service_date" label="Data do serviço" required error={err('service_date')}>
          <Input type="date" max={today} {...register('service_date')} />
        </FormField>
        <FormField id="description" label="Descrição do serviço" required error={err('description')} className="sm:col-span-2">
          <Textarea rows={2} maxLength={500} {...register('description')} />
        </FormField>
        <FormField id="odometer_km" label="Quilometragem no serviço (km)" error={err('odometer_km')}
          hint={vehicle ? `Atual do veículo: ${vehicle.odometer_km.toLocaleString('pt-BR')} km. Um valor maior atualiza o veículo.` : undefined}>
          <MaskedInput mask={digits} inputMode="numeric" {...register('odometer_km')} />
        </FormField>
        <FormField id="supplier" label="Oficina / fornecedor" error={err('supplier')}>
          <Input maxLength={150} {...register('supplier')} />
        </FormField>
        <FormField id="rental_id" label="Locação vinculada" error={err('rental_id')} className="sm:col-span-2"
          hint="Opcional. Use quando o serviço aconteceu durante uma locação (ex.: avaria com o motorista).">
          <NativeSelect {...register('rental_id')}>
            <option value="">Nenhuma</option>
            {rentals.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </NativeSelect>
        </FormField>
      </FormSection>

      <FormSection title="Custos e pagamento">
        <FormField id="labor_amount" label="Mão de obra (R$)" error={err('labor_amount')}>
          <MaskedInput mask={maskMoneyInput} inputMode="decimal" {...register('labor_amount')} />
        </FormField>
        <FormField id="parts_amount" label="Peças (R$)" error={err('parts_amount')}>
          <MaskedInput mask={maskMoneyInput} inputMode="decimal" {...register('parts_amount')} />
        </FormField>
        <p className="text-sm sm:col-span-2">Total: <span className="font-mono font-semibold">{formatBRL(total)}</span></p>
        <FormField id="payment_status" label="Situação do pagamento" required error={err('payment_status')}>
          <NativeSelect {...register('payment_status')}>
            <option value="pago">Pago</option>
            <option value="pendente">A pagar</option>
          </NativeSelect>
        </FormField>
        <FormField id="payment_method" label="Forma de pagamento" error={err('payment_method')}>
          <NativeSelect {...register('payment_method')}>
            <option value="">Não informada</option>
            {Object.entries(PAYMENT_METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </FormField>
        {status === 'pago' ? (
          <FormField id="paid_on" label="Data do pagamento" required error={err('paid_on')}>
            <Input type="date" max={today} {...register('paid_on')} />
          </FormField>
        ) : (
          <FormField id="due_date" label="Vencimento" error={err('due_date')}>
            <Input type="date" {...register('due_date')} />
          </FormField>
        )}
        <FormField id="notes" label="Observações" error={err('notes')} className="sm:col-span-2">
          <Textarea rows={3} maxLength={2000} {...register('notes')} />
        </FormField>
      </FormSection>

      <div className="flex justify-end">
        <SubmitButton pending={pending}>{recordId ? 'Salvar alterações' : 'Registrar manutenção'}</SubmitButton>
      </div>
    </form>
  )
}
