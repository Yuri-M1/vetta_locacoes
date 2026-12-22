import { z } from 'zod'
import { isValidCnpj, normalizeCnpj } from '@/lib/br/cnpj'
import { isValidCpf } from '@/lib/br/cpf'
import { MARITAL_STATUS } from '@/lib/labels'
import {
  intInRange, optionalCep, optionalCpfOrCnpj, optionalEmail, optionalPhone, optionalText, optionalUf, percent, requiredText,
} from './common'

export const PERSON_TYPES = { pj: 'Pessoa jurídica (CNPJ)', pf: 'Pessoa física (CPF)' } as const

export const BANK_ACCOUNT_TYPES = { corrente: 'Conta corrente', poupanca: 'Poupança', pagamento: 'Conta de pagamento' } as const
export const PIX_KEY_TYPES = { cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', telefone: 'Telefone', aleatoria: 'Chave aleatória' } as const

const enumOrNull = <T extends Record<string, string>>(values: T, message: string) =>
  z
    .string()
    .refine((v) => v === '' || v in values, message)
    .transform((v) => (v === '' ? null : (v as keyof T & string)))

export const companySettingsSchema = z
  .object({
    person_type: z.enum(['pj', 'pf'], { message: 'Selecione o tipo de pessoa.' }),
    legal_name: requiredText('o nome ou a razão social', 200),
    trade_name: optionalText(120),
    // Obrigatório conforme o tipo de pessoa (ver superRefine).
    cnpj: z
      .string()
      .trim()
      .refine((v) => v === '' || isValidCnpj(v), 'CNPJ inválido.')
      .transform((v) => (v === '' ? null : normalizeCnpj(v))),
    cpf: z
      .string()
      .trim()
      .refine((v) => v === '' || isValidCpf(v), 'CPF inválido.')
      .transform((v) => (v === '' ? null : v.replace(/\D/g, ''))),
    rg: optionalText(30),
    rg_issuer: optionalText(30),
    nationality: optionalText(60),
    marital_status: enumOrNull(MARITAL_STATUS, 'Estado civil inválido.'),
    profession: optionalText(100),
    // Representante legal (pessoa jurídica): qualificação da LOCADORA nos contratos.
    legal_rep_name: z
      .string()
      .trim()
      .max(150, 'Até 150 caracteres.')
      .refine((v) => v === '' || v.length >= 3, 'Informe o nome completo.')
      .transform((v) => v || null),
    legal_rep_cpf: z
      .string()
      .trim()
      .refine((v) => v === '' || isValidCpf(v), 'CPF inválido.')
      .transform((v) => (v === '' ? null : v.replace(/\D/g, ''))),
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
    if (v.person_type === 'pj' && !v.cnpj) ctx.addIssue({ code: 'custom', path: ['cnpj'], message: 'Informe o CNPJ.' })
    if (v.person_type === 'pf' && !v.cpf) ctx.addIssue({ code: 'custom', path: ['cpf'], message: 'Informe o CPF.' })
    if (v.person_type === 'pj' && (v.legal_rep_name === null) !== (v.legal_rep_cpf === null)) {
      ctx.addIssue({ code: 'custom', path: [v.legal_rep_name ? 'legal_rep_cpf' : 'legal_rep_name'], message: 'Informe o nome e o CPF do representante legal.' })
    }
    if ((v.pix_key_type === null) !== (v.pix_key === null)) {
      ctx.addIssue({ code: 'custom', path: [v.pix_key ? 'pix_key_type' : 'pix_key'], message: 'Informe o tipo e a chave Pix.' })
    }
  })

export type CompanySettingsInput = z.input<typeof companySettingsSchema>
export type CompanySettingsData = z.output<typeof companySettingsSchema>
