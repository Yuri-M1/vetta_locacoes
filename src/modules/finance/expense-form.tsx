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
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '@/lib/labels'
import { expenseSchema, type ExpenseData, type ExpenseInput } from '@/schemas/finance'
import { createExpenseAction, updateExpenseAction } from './actions'

type Props = {
  expenseId?: string
  defaults: ExpenseInput
  vehicles: { id: string; plate: string; brand: string; model: string }[]
  today: string
}

export function ExpenseForm({ expenseId, defaults, vehicles, today }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const form = useForm<ExpenseInput, unknown, ExpenseData>({ resolver: zodResolver(expenseSchema), defaultValues: defaults, mode: 'onBlur' })
  const { register, control, formState: { errors } } = form
  const err = (k: keyof ExpenseInput) => errors[k]?.message
  const status = useWatch({ control, name: 'status' })

  const onSubmit = form.handleSubmit(() =>
    startTransition(async () => {
      const values = form.getValues()
      const result = expenseId ? await updateExpenseAction(expenseId, values) : await createExpenseAction(values)
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      const id = expenseId ?? (result.data as { id: string } | undefined)?.id
      router.push(id ? `/financeiro/despesas/${id}` : '/financeiro/despesas')
      router.refresh()
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormSection title="Despesa" description="Seguro, IPVA, licenciamento, rastreador, administração e outras despesas operacionais. Manutenções ficam no módulo Manutenção.">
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
          <Input maxLength={300} {...register('description')} />
        </FormField>
        <FormField id="supplier" label="Fornecedor" error={err('supplier')}>
          <Input maxLength={150} {...register('supplier')} />
        </FormField>
        <FormField id="amount" label="Valor (R$)" required error={err('amount')}>
          <MaskedInput mask={maskMoneyInput} inputMode="decimal" {...register('amount')} />
        </FormField>
        <FormField id="competence_date" label="Data da despesa (competência)" required error={err('competence_date')} hint="Mês a que a despesa pertence no resultado. Pode ser futura (entra na previsão).">
          <Input type="date" {...register('competence_date')} />
        </FormField>
        <FormField id="due_date" label="Vencimento" error={err('due_date')}>
          <Input type="date" {...register('due_date')} />
        </FormField>
      </FormSection>

      <FormSection title="Pagamento">
        <FormField id="status" label="Situação" required error={err('status')}>
          <NativeSelect {...register('status')}>
            <option value="pendente">A pagar</option>
            <option value="pago">Paga</option>
          </NativeSelect>
        </FormField>
        <FormField id="payment_method" label="Forma de pagamento" error={err('payment_method')}>
          <NativeSelect {...register('payment_method')}>
            <option value="">Não informada</option>
            {Object.entries(PAYMENT_METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </FormField>
        {status === 'pago' && (
          <FormField id="paid_on" label="Data do pagamento" required error={err('paid_on')}>
            <Input type="date" max={today} {...register('paid_on')} />
          </FormField>
        )}
        <FormField id="notes" label="Observações" error={err('notes')} className="sm:col-span-2">
          <Textarea rows={3} maxLength={2000} {...register('notes')} />
        </FormField>
      </FormSection>

      <div className="flex justify-end gap-2">
        <SubmitButton pending={pending}>{expenseId ? 'Salvar alterações' : 'Registrar despesa'}</SubmitButton>
      </div>
    </form>
  )
}
