import { z } from 'zod'
import {
  intInRange, optionalCep, optionalCpfOrCnpj, optionalEmail, optionalPhone, optionalText, optionalUf, percent, requiredCnpj, requiredText,
} from './common'

export const BANK_ACCOUNT_TYPES = { corrente: 'Conta corrente', poupanca: 'Poupança', pagamento: 'Conta de pagamento' } as const
export const PIX_KEY_TYPES = { cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', telefone: 'Telefone', aleatoria: 'Chave aleatória' } as const

const enumOrNull = <T extends Record<string, string>>(values: T, message: string) =>
  z
    .string()
    .refine((v) => v === '' || v in values, message)
    .transform((v) => (v === '' ? null : (v as keyof T & string)))

export const companySettingsSchema = z
  .object({
    legal_name: requiredText('a razão social', 200),
    trade_name: optionalText(120),
    cnpj: requiredCnpj,
    state_registration: optionalText(30),
    municipal_registration: optionalText(30),
    email: optionalEmail,
    phone: optionalPhone,
    whatsapp: optionalPhone,
    website: optionalText(200),
    address_zip: optionalCep,
    address_street: optionalText(200),
    address_number: optionalText(20),
    address_complement: optionalText(100),
    address_district: optionalText(100),
    address_city: optionalText(100),
    address_state: optionalUf,
    bank_name: optionalText(100),
    bank_code: z
      .string()
      .trim()
      .refine((v) => v === '' || /^\d{3}$/.test(v), 'Código do banco: 3 dígitos.')
      .transform((v) => (v === '' ? null : v)),
    bank_agency: optionalText(20),
    bank_account: optionalText(30),
    bank_account_type: enumOrNull(BANK_ACCOUNT_TYPES, 'Tipo de conta inválido.'),
    bank_holder_name: optionalText(200),
    bank_holder_document: optionalCpfOrCnpj,
    pix_key_type: enumOrNull(PIX_KEY_TYPES, 'Tipo de chave inválido.'),
    pix_key: optionalText(140),
    late_fee_percent: percent('Multa'),
    monthly_interest_percent: percent('Juros'),
    grace_days: intInRange('Tolerância', 0, 30),
    contract_jurisdiction: optionalText(120),
    expiry_alert_days: intInRange('Antecedência dos alertas', 1, 120),
  })
  .superRefine((v, ctx) => {
    if ((v.pix_key_type === null) !== (v.pix_key === null)) {
      ctx.addIssue({ code: 'custom', path: [v.pix_key ? 'pix_key_type' : 'pix_key'], message: 'Informe o tipo e a chave Pix.' })
    }
  })

export type CompanySettingsInput = z.input<typeof companySettingsSchema>
export type CompanySettingsData = z.output<typeof companySettingsSchema>
