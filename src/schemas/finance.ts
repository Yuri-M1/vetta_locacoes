import { z } from 'zod'
import { ADJUSTMENT_KINDS, DEPOSIT_MOVEMENT_KINDS, EXPENSE_CATEGORIES, PAYMENT_METHODS } from '@/lib/labels'
import { enumOrNull, moneyOrZero, optionalDate, optionalText, requiredDate, requiredEnum, requiredMoney, requiredText } from './common'

export const paymentSchema = z
  .object({
    paid_on: requiredDate('a data do pagamento'),
    amount: requiredMoney('o valor recebido'),
    method: requiredEnum(PAYMENT_METHODS, 'Selecione a forma de pagamento.'),
    reference: optionalText(120),
    notes: optionalText(500),
    fine: moneyOrZero,
    interest: moneyOrZero,
    discount: moneyOrZero,
    discount_reason: optionalText(300),
  })
  .superRefine((v, ctx) => {
    if (v.discount > 0 && (!v.discount_reason || v.discount_reason.length < 3)) {
      ctx.addIssue({ code: 'custom', path: ['discount_reason'], message: 'Informe o motivo do desconto.' })
    }
  })
export type PaymentInput = z.input<typeof paymentSchema>

export const adjustmentSchema = z.object({
  kind: requiredEnum(ADJUSTMENT_KINDS, 'Selecione o tipo de ajuste.'),
  amount: requiredMoney('o valor'),
  reason: requiredText('o motivo', 300).refine((v) => v.length >= 3, 'Informe o motivo.'),
  adjusted_on: requiredDate('a data'),
})

export const reverseSchema = z.object({
  reason: requiredText('o motivo do estorno', 300).refine((v) => v.length >= 3, 'Informe o motivo do estorno.'),
})

export const depositSchema = z
  .object({
    kind: requiredEnum(DEPOSIT_MOVEMENT_KINDS, 'Selecione o tipo de movimento.'),
    amount: requiredMoney('o valor'),
    moved_on: requiredDate('a data'),
    method: enumOrNull(PAYMENT_METHODS, 'Forma de pagamento inválida.'),
    reason: optionalText(300),
  })
  .superRefine((v, ctx) => {
    if (v.kind !== 'desconto' && !v.method) {
      ctx.addIssue({ code: 'custom', path: ['method'], message: 'Selecione a forma de pagamento.' })
    }
    if (v.kind === 'desconto' && (!v.reason || v.reason.length < 3)) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Informe a justificativa do desconto.' })
    }
  })

export const expenseSchema = z
  .object({
    category: requiredEnum(EXPENSE_CATEGORIES, 'Selecione a categoria.'),
    vehicle_id: z.union([z.uuid(), z.literal('')]).transform((v) => (v === '' ? null : v)),
    description: requiredText('a descrição', 300),
    competence_date: requiredDate('a data da despesa'),
    due_date: optionalDate,
    amount: requiredMoney('o valor'),
    status: z.enum(['pendente', 'pago'], { message: 'Selecione a situação.' }),
    paid_on: optionalDate,
    payment_method: enumOrNull(PAYMENT_METHODS, 'Forma de pagamento inválida.'),
    supplier: optionalText(150),
    notes: optionalText(2000),
  })
  .superRefine((v, ctx) => {
    if (v.status === 'pago' && !v.paid_on) {
      ctx.addIssue({ code: 'custom', path: ['paid_on'], message: 'Informe a data do pagamento.' })
    }
  })
export type ExpenseInput = z.input<typeof expenseSchema>
export type ExpenseData = z.output<typeof expenseSchema>

export const payPayableSchema = z.object({
  paid_on: requiredDate('a data do pagamento'),
  payment_method: requiredEnum(PAYMENT_METHODS, 'Selecione a forma de pagamento.'),
})
