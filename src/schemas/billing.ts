import { z } from 'zod'
import { isValidCnpj, normalizeCnpj } from '@/lib/br/cnpj'
import { isValidCpf } from '@/lib/br/cpf'
import { toE164 } from '@/lib/br/phone'

/** Dados de cobrança da locadora (enviados ao Asaas; o CPF/CNPJ não é guardado no Rodatrampo). */
export const billingCustomerSchema = z.object({
  name: z.string().trim().min(3, 'Informe o nome ou a razão social.').max(120),
  document: z.string().trim().transform((v, ctx) => {
    const n = normalizeCnpj(v)
    if (/^\d{11}$/.test(n) && isValidCpf(n)) return n
    if (n.length === 14 && isValidCnpj(n)) return n
    ctx.addIssue({ code: 'custom', message: 'CPF ou CNPJ inválido.' })
    return z.NEVER
  }),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email('E-mail inválido.')),
  mobile: z.string().trim().transform((v, ctx) => {
    if (!v) return null
    const e164 = toE164(v)
    if (!e164) {
      ctx.addIssue({ code: 'custom', message: 'Celular inválido.' })
      return z.NEVER
    }
    return e164
  }),
})
export type BillingCustomerInput = z.input<typeof billingCustomerSchema>

/** Celular no formato do Asaas (DDD + número, só números brasileiros). */
export function asaasMobile(e164: string | null): string | null {
  return e164?.startsWith('+55') ? e164.slice(3) : null
}
