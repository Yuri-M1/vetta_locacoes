import { z } from 'zod'
import { ADJUSTMENT_KINDS, DEPOSIT_MOVEMENT_KINDS, EXPENSE_CATEGORIES, EXPENSE_FREQUENCIES, PAYMENT_METHODS } from '@/lib/labels'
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

/** Edição de parcela: valores DESTA parcela (já proporcionais), sempre com motivo. */
export const receivableEditSchema = z
  .object({
    due_date: requiredDate('o vencimento'),
    rent: requiredMoney('o valor do aluguel'),
    fee: moneyOrZero,
    discount: moneyOrZero,
    description: optionalText(300),
    reason: requiredText('o motivo da alteração', 300).refine((v) => v.length >= 3, 'Informe o motivo da alteração.'),
  })
  .superRefine((v, ctx) => {
    if (v.discount > v.rent + v.fee) {
      ctx.addIssue({ code: 'custom', path: ['discount'], message: 'O desconto não pode passar do aluguel mais as taxas.' })
    } else if (v.rent + v.fee - v.discount <= 0) {
      ctx.addIssue({ code: 'custom', path: ['discount'], message: 'O valor da parcela deve ser maior que zero. Para não cobrar, exclua a parcela.' })
    }
  })

export const receivableDeleteSchema = z.object({
  reason: requiredText('o motivo da exclusão', 300).refine((v) => v.length >= 3, 'Informe o motivo da exclusão.'),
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

/** Despesa recorrente (semanal/mensal): gera os lançamentos futuros. */
export const recurrenceSchema = z
  .object({
    category: requiredEnum(EXPENSE_CATEGORIES, 'Selecione a categoria.'),
    vehicle_id: z.union([z.uuid(), z.literal('')]).transform((v) => (v === '' ? null : v)),
    description: requiredText('a descrição', 300).refine((v) => v.length >= 3, 'Informe a descrição.'),
    amount: requiredMoney('o valor'),
    frequency: requiredEnum(EXPENSE_FREQUENCIES, 'Selecione a periodicidade.'),
    start_date: requiredDate('a data do primeiro lançamento'),
    end_date: optionalDate,
    payment_method: enumOrNull(PAYMENT_METHODS, 'Forma de pagamento inválida.'),
    supplier: optionalText(150),
    notes: optionalText(2000),
  })
  .superRefine((v, ctx) => {
    if (v.end_date && v.end_date < v.start_date) {
      ctx.addIssue({ code: 'custom', path: ['end_date'], message: 'O término não pode ser anterior ao primeiro lançamento.' })
    }
  })
export type RecurrenceInput = z.input<typeof recurrenceSchema>
export type RecurrenceData = z.output<typeof recurrenceSchema>

export const endRecurrenceSchema = z.object({ end_date: requiredDate('a data de término') })

export const payPayableSchema = z.object({
  paid_on: requiredDate('a data do pagamento'),
  payment_method: requiredEnum(PAYMENT_METHODS, 'Selecione a forma de pagamento.'),
})
