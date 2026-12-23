import { z } from 'zod'
import { lastFirstDueDate } from '@/lib/rentals'
import { addDaysISO } from '@/lib/br/cnh'
import { contractKindSchema } from './contracts'
import { BILLING_PERIODS, PAYMENT_METHODS, RETURN_VEHICLE_STATUS } from '@/lib/labels'
import {
  enumOrNull, moneyOrZero, optionalInt, optionalMoney, optionalPercent, optionalText, requiredDate, requiredEnum, requiredInt, requiredMoney, requiredText,
} from './common'

const uuid = (message: string) => z.uuid({ message })
const formatBR = (iso: string) => iso.split('-').reverse().join('/')

const rentalObject = z.object({
    driver_id: uuid('Selecione o motorista.'),
    vehicle_id: uuid('Selecione o veículo.'),
    start_date: requiredDate('a data de início'),
    expected_end_date: requiredDate('o término previsto'),
    billing_period: requiredEnum(BILLING_PERIODS, 'Selecione a periodicidade.'),
    rent_amount: requiredMoney('o valor do aluguel'),
    fee_amount: moneyOrZero,
    fee_description: optionalText(200),
    discount_amount: moneyOrZero,
    first_due_date: requiredDate('o primeiro vencimento'),
    deposit_amount: moneyOrZero,
    payment_method: enumOrNull(PAYMENT_METHODS, 'Forma de pagamento inválida.'),
    km_limit: optionalInt('Franquia de km', 100, 100_000),
    excess_km_fee: optionalMoney,
    late_fine_percent: optionalPercent('Multa por atraso', 20),
    late_interest_percent: optionalPercent('Juros de mora', 10),
    maintenance_policy: optionalText(2000),
    fuel_policy: optionalText(2000),
    insurance_terms: optionalText(2000),
    contract_kind: contractKindSchema,
    notes: optionalText(4000),
    allow_concurrent: z.boolean(),
  })

type RentalShape = z.output<typeof rentalObject>
type Ctx = z.RefinementCtx

function checkFirstDue(v: RentalShape, ctx: Ctx) {
  const last = lastFirstDueDate(v.start_date, v.billing_period)
  if (v.first_due_date <= v.start_date || v.first_due_date > last) {
    ctx.addIssue({
      code: 'custom',
      path: ['first_due_date'],
      message: `O primeiro vencimento deve ficar entre ${formatBR(addDaysISO(v.start_date, 1))} e ${formatBR(last)} (pagamento após o uso).`,
    })
  }
}

function checkRental(v: RentalShape, ctx: Ctx) {
    if (v.expected_end_date <= v.start_date) {
      ctx.addIssue({ code: 'custom', path: ['expected_end_date'], message: 'O término deve ser depois do início.' })
    }
    if (v.discount_amount > v.rent_amount + v.fee_amount) {
      ctx.addIssue({ code: 'custom', path: ['discount_amount'], message: 'O desconto não pode passar do valor cobrado.' })
    }
    if ((v.km_limit === null) !== (v.excess_km_fee === null)) {
      ctx.addIssue({
        code: 'custom',
        path: [v.km_limit === null ? 'km_limit' : 'excess_km_fee'],
        message: 'Informe a franquia e o valor do km excedente (ou deixe os dois em branco).',
      })
    }
}

export const rentalSchema = rentalObject.superRefine((v, ctx) => {
  checkRental(v, ctx)
  checkFirstDue(v, ctx)
})

export type RentalInput = z.input<typeof rentalSchema>
export type RentalData = z.output<typeof rentalSchema>

/**
 * Locação em andamento (ativa ou suspensa): mesmos campos e um motivo obrigatório. O primeiro
 * vencimento é conferido no banco só se início, vencimento ou periodicidade mudarem (um
 * aditamento pode ter mudado o ciclo de cobrança).
 */
export const activeRentalPreviewSchema = rentalObject.superRefine(checkRental)
export const activeRentalEditSchema = rentalObject
  .extend({ edit_reason: requiredText('o motivo da alteração', 300).refine((v) => v.length >= 3, 'Informe o motivo da alteração.') })
  .superRefine(checkRental)
export type RentalFormInput = RentalInput & { edit_reason?: string }

export const RENTAL_STEPS = [
  { title: 'Motorista e veículo', fields: ['driver_id', 'vehicle_id', 'allow_concurrent'] },
  {
    title: 'Período e valores',
    fields: ['start_date', 'expected_end_date', 'billing_period', 'rent_amount', 'fee_amount', 'fee_description', 'discount_amount', 'first_due_date', 'deposit_amount', 'payment_method'],
  },
  { title: 'Condições', fields: ['contract_kind', 'km_limit', 'excess_km_fee', 'late_fine_percent', 'late_interest_percent', 'maintenance_policy', 'fuel_policy', 'insurance_terms', 'notes'] },
] as const satisfies readonly { title: string; fields: readonly (keyof RentalInput)[] }[]

export const ACTIVE_RENTAL_STEPS = [
  RENTAL_STEPS[0],
  RENTAL_STEPS[1],
  { title: 'Condições e motivo', fields: [...RENTAL_STEPS[2].fields, 'edit_reason'] },
] as const satisfies readonly { title: string; fields: readonly (keyof RentalFormInput)[] }[]

// --- Operações ----------------------------------------------------------------

const returnStatus = z.enum(RETURN_VEHICLE_STATUS, { message: 'Escolha a situação do veículo devolvido.' })

export const activateSchema = z.object({ odometer_start: requiredInt('a km de entrega', 0, 3_000_000) })
export const reasonSchema = z.object({ reason: requiredText('o motivo', 500) })
export const cancelSchema = z.object({ reason: requiredText('o motivo', 500), vehicle_status: returnStatus })
export const closeSchema = z.object({
  end_date: requiredDate('a data de devolução'),
  odometer_end: requiredInt('a km de devolução', 0, 3_000_000),
  vehicle_status: returnStatus,
  notes: optionalText(500),
})
export const renewSchema = z.object({ new_end: requiredDate('o novo término'), notes: optionalText(500) })
export const amendSchema = z
  .object({
    effective: requiredDate('o início do aditamento'),
    billing_period: requiredEnum(BILLING_PERIODS, 'Selecione a periodicidade.'),
    rent_amount: requiredMoney('o valor do aluguel'),
    fee_amount: moneyOrZero,
    discount_amount: moneyOrZero,
    notes: requiredText('a descrição do aditamento', 500),
  })
  .refine((v) => v.discount_amount <= v.rent_amount + v.fee_amount, { path: ['discount_amount'], message: 'O desconto não pode passar do valor cobrado.' })
export const changeVehicleSchema = z.object({
  new_vehicle_id: uuid('Selecione o novo veículo.'),
  change_date: requiredDate('a data da troca'),
  odometer_old_end: requiredInt('a km de devolução', 0, 3_000_000),
  odometer_new_start: requiredInt('a km de entrega', 0, 3_000_000),
  old_vehicle_status: returnStatus,
  notes: optionalText(500),
})
