import { z } from 'zod'
import { parseBRL } from '@/lib/br/money'
import { COST_RESPONSIBILITY } from '@/lib/labels'
import { optionalText, requiredEnum, requiredMoney } from './common'

/** Condições do anúncio do veículo (aba Anúncio). Os mesmos limites estão no banco. */
export const listingSchema = z
  .object({
    weekly_price: requiredMoney('o valor semanal', 100_000),
    deposit_amount: z
      .string()
      .trim()
      .transform((v, ctx) => {
        if (v === '') return 0
        const n = parseBRL(v)
        if (n === null || n < 0 || n > 1_000_000) {
          ctx.addIssue({ code: 'custom', message: 'Valor inválido.' })
          return z.NEVER
        }
        return n
      }),
    deposit_installments: z
      .string()
      .trim()
      .transform((v) => Number(v || '1'))
      .refine((n) => Number.isInteger(n) && n >= 1 && n <= 24, 'Informe de 1 a 24 parcelas.'),
    maintenance_by: requiredEnum(COST_RESPONSIBILITY, 'Selecione quem paga a manutenção.'),
    insurance_by: requiredEnum(COST_RESPONSIBILITY, 'Selecione quem paga o seguro.'),
    notes: optionalText(500),
    active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.deposit_amount === 0 && v.deposit_installments > 1) {
      ctx.addIssue({ code: 'custom', path: ['deposit_installments'], message: 'Sem caução, deixe 1 parcela.' })
    }
  })

export type ListingInput = z.input<typeof listingSchema>
export type ListingData = z.output<typeof listingSchema>
