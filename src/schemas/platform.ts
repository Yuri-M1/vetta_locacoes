import { z } from 'zod'
import { parseBRL } from '@/lib/br/money'
import { toE164 } from '@/lib/br/phone'

const money = (msg: string) => z.string().trim().transform((v, ctx) => {
  const n = parseBRL(v)
  if (n === null || n < 0) {
    ctx.addIssue({ code: 'custom', message: msg })
    return z.NEVER
  }
  return n
})
const isoDate = (msg: string) => z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, msg)

export const PAYMENT_METHODS = [
  { value: 'pix', label: 'Pix' },
  { value: 'boleto', label: 'Boleto' },
  { value: 'cartao', label: 'Cartão' },
  { value: 'transferencia', label: 'Transferência' },
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'outro', label: 'Outro' },
] as const

export const tenantPaymentSchema = z.object({
  amount: money('Informe o valor pago.').refine((v) => v > 0, 'Informe o valor pago.'),
  paid_on: isoDate('Informe a data do pagamento.'),
  months: z.coerce.number().int().min(1, 'De 1 a 24 meses.').max(24, 'De 1 a 24 meses.'),
  period_start: z.union([isoDate('Data de início inválida.'), z.literal('')]).transform((v) => v || null),
  method: z.enum(['pix', 'boleto', 'cartao', 'transferencia', 'dinheiro', 'outro']),
  notes: z.string().trim().max(1000).transform((v) => v || null),
})
export type TenantPaymentInput = z.input<typeof tenantPaymentSchema>

export const tenantUpdateSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome.').max(120),
  price_per_vehicle: z.string().trim().transform((v, ctx) => {
    if (!v) return null
    const n = parseBRL(v)
    if (n === null || n < 0) {
      ctx.addIssue({ code: 'custom', message: 'Valor inválido.' })
      return z.NEVER
    }
    return n
  }),
  trial_ends_on: isoDate('Informe o fim do teste.'),
  billing_exempt: z.boolean(),
  notes: z.string().trim().max(4000).transform((v) => v || null),
})
export type TenantUpdateInput = z.input<typeof tenantUpdateSchema>

export const platformSettingsSchema = z.object({
  price_per_vehicle: money('Informe o preço por veículo.'),
  trial_days: z.coerce.number().int().min(1, 'De 1 a 90 dias.').max(90, 'De 1 a 90 dias.'),
  grace_days: z.coerce.number().int().min(0, 'De 0 a 30 dias.').max(30, 'De 0 a 30 dias.'),
  charge_days_before: z.coerce.number().int().min(1, 'De 1 a 30 dias.').max(30, 'De 1 a 30 dias.'),
  payment_instructions: z.string().trim().max(2000).transform((v) => v || null),
  contact_email: z.string().trim().toLowerCase().max(254).refine((v) => !v || z.email().safeParse(v).success, 'E-mail inválido.')
    .transform((v) => v || null),
  contact_whatsapp: z.string().trim().transform((v, ctx) => {
    if (!v) return null
    const e164 = toE164(v)
    if (!e164) {
      ctx.addIssue({ code: 'custom', message: 'Telefone inválido.' })
      return z.NEVER
    }
    return e164
  }),
})
export type PlatformSettingsInput = z.input<typeof platformSettingsSchema>
