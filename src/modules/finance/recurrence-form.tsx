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
import { maskMoneyInput } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { EXPENSE_CATEGORIES, EXPENSE_FREQUENCIES, PAYMENT_METHODS } from '@/lib/labels'
import { recurrenceSchema, type RecurrenceData, type RecurrenceInput } from '@/schemas/finance'
import { saveRecurrenceAction } from './actions'

type Props = {
  recurrenceId?: string
  defaults: RecurrenceInput
  vehicles: { id: string; plate: string; brand: string; model: string }[]
  today: string
}

const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

/** Texto de quando a despesa se repete, a partir do primeiro lançamento. */
function repeatHint(frequency: string, start: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return undefined
  const [y, m, d] = start.split('-').map(Number)
  if (frequency === 'semanal') return `Toda ${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, a partir de ${formatDate(start)}.`
  if (frequency === 'mensal') return `Todo dia ${d} de cada mês${d > 28 ? ' (ou o último dia, em meses mais curtos)' : ''}, a partir de ${formatDate(start)}.`
  return undefined
}

/** Despesa recorrente: seguro, rastreador e outras despesas que se repetem toda semana ou todo mês. */
export function RecurrenceForm({ recurrenceId, defaults, vehicles, today }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const form = useForm<RecurrenceInput, unknown, RecurrenceData>({ resolver: zodResolver(recurrenceSchema), defaultValues: defaults, mode: 'onBlur' })
  const { register, control, formState: { errors } } = form
  const err = (k: keyof RecurrenceInput) => errors[k]?.message
  const [frequency, start] = useWatch({ control, name: ['frequency', 'start_date'] })
  const editing = Boolean(recurrenceId)

  const onSubmit = form.handleSubmit(() =>
    startTransition(async () => {
      const result = await saveRecurrenceAction(recurrenceId ?? null, form.getValues())
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      router.push(`/financeiro/despesas/recorrentes/${recurrenceId ?? result.data?.id ?? ''}`)
      router.refresh()
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormSection title="Despesa recorrente" description="Seguro, locação de rastreador e outras despesas que se repetem. O sistema gera os lançamentos dos próximos 12 meses, que entram na previsão; cada lançamento é pago ou ajustado individualmente.">
        <FormField id="category" label="Categoria" required error={err('category')}>
          <NativeSelect {...register('category')}>
            <option value="">Selecione</option>
            {Object.entries(EXPENSE_CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </FormField>
        <FormField id="vehicle_id" label="Veículo" error={err('vehicle_id')} hint="Deixe em branco para despesa geral da operação.">
          <NativeSelect {...register('vehicle_id')}>
            <option value="">Operação geral (sem veículo)</option>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{formatPlate(v.plate)} · {v.brand} {v.model}</option>)}
          </NativeSelect>
        </FormField>
        <FormField id="description" label="Descrição" required error={err('description')} className="sm:col-span-2">
          <Input maxLength={300} placeholder="Ex.: Seguro do veículo, locação do rastreador" {...register('description')} />
        </FormField>
        <FormField id="amount" label="Valor de cada lançamento (R$)" required error={err('amount')}>
          <MaskedInput mask={maskMoneyInput} inputMode="decimal" {...register('amount')} />
        </FormField>
        <FormField id="frequency" label="Repetição" required error={err('frequency')} hint={editing ? 'Não muda depois de criada.' : undefined}>
          {editing ? (
            <Input readOnly value={EXPENSE_FREQUENCIES[frequency as keyof typeof EXPENSE_FREQUENCIES] ?? ''} />
          ) : (
            <NativeSelect {...register('frequency')}>
              <option value="">Selecione</option>
              {Object.entries(EXPENSE_FREQUENCIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </NativeSelect>
          )}
        </FormField>
        {editing && <input type="hidden" {...register('frequency')} />}
        <FormField id="start_date" label="Primeiro lançamento (vencimento)" required error={err('start_date')}
          hint={editing && start !== defaults.start_date
            ? `${repeatHint(frequency, start) ?? ''} Os lançamentos a pagar fora das novas datas serão cancelados e os que faltam, gerados; os pagos não mudam.`.trim()
            : repeatHint(frequency, start)}>
          <Input type="date" {...register('start_date')} />
        </FormField>
        <FormField id="end_date" label="Término (opcional)" error={err('end_date')} hint="Sem término, a despesa se repete até ser encerrada.">
          <Input type="date" min={start || today} {...register('end_date')} />
        </FormField>
        <FormField id="supplier" label="Fornecedor" error={err('supplier')}>
          <Input maxLength={150} {...register('supplier')} />
        </FormField>
        <FormField id="payment_method" label="Forma de pagamento" error={err('payment_method')}>
          <NativeSelect {...register('payment_method')}>
            <option value="">Não informada</option>
            {Object.entries(PAYMENT_METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </FormField>
        <FormField id="notes" label="Observações" error={err('notes')} className="sm:col-span-2">
          <Textarea rows={3} maxLength={2000} {...register('notes')} />
        </FormField>
      </FormSection>
      {editing && (
        <p className="text-sm text-muted-foreground">Ao salvar, os lançamentos de hoje em diante ainda a pagar recebem os novos dados. Se o primeiro lançamento mudar, as datas dos lançamentos a pagar são refeitas. Lançamentos pagos não mudam.</p>
      )}
      <div className="flex justify-end">
        <SubmitButton pending={pending}>{editing ? 'Salvar alterações' : 'Criar despesa recorrente'}</SubmitButton>
      </div>
    </form>
  )
}
