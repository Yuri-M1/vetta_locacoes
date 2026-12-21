import { z } from 'zod'
import { isValidCpf, onlyDigits } from '@/lib/br/cpf'
import { CNH_CATEGORIES, isValidCnhNumber } from '@/lib/br/cnh'
import { isMobilePhone, toE164 } from '@/lib/br/phone'
import { todayISO } from '@/lib/br/date'
import { DRIVER_APPS, DRIVER_STATUS, MARITAL_STATUS } from '@/lib/labels'
import {
  enumOrNull, optionalCep, optionalEmail, optionalInt, optionalPhone, optionalText, optionalUf, requiredDate, requiredEnum, requiredText,
} from './common'

const minus18 = () => {
  const [y, m, d] = todayISO().split('-')
  return `${Number(y) - 18}-${m}-${d}`
}

export const driverSchema = z
  .object({
    full_name: requiredText('o nome completo', 150).refine((v) => v.split(/\s+/).length >= 2, 'Informe nome e sobrenome.'),
    cpf: z.string().trim().refine(isValidCpf, 'CPF inválido.').transform(onlyDigits),
    rg: optionalText(20),
    rg_issuer: optionalText(20),
    birth_date: requiredDate('a data de nascimento').refine((v) => v <= minus18(), 'O motorista precisa ter pelo menos 18 anos.'),
    marital_status: enumOrNull(MARITAL_STATUS, 'Estado civil inválido.'),
    email: optionalEmail,
    mobile_phone: z
      .string()
      .trim()
      .min(1, 'Informe o celular.')
      .refine(isMobilePhone, 'Informe um celular válido com DDD.')
      .transform((v) => toE164(v) as string),
    whatsapp: optionalPhone,
    address_zip: optionalCep,
    address_street: optionalText(200),
    address_number: optionalText(20),
    address_complement: optionalText(100),
    address_district: optionalText(100),
    address_city: optionalText(100),
    address_state: optionalUf,
    cnh_number: z.string().trim().refine(isValidCnhNumber, 'A CNH tem 11 dígitos.').transform(onlyDigits),
    cnh_category: requiredEnum(Object.fromEntries(CNH_CATEGORIES.map((c) => [c, c])), 'Selecione a categoria.'),
    cnh_expiry_date: requiredDate('a validade da CNH'),
    cnh_ear: z.boolean(),
    apps: z.array(z.enum(Object.keys(DRIVER_APPS) as [keyof typeof DRIVER_APPS, ...(keyof typeof DRIVER_APPS)[]])),
    experience_years: optionalInt('Experiência', 0, 60),
    status: requiredEnum(DRIVER_STATUS, 'Situação inválida.'),
    status_reason: optionalText(500),
    notes: optionalText(2000),
  })
  .superRefine((v, ctx) => {
    if (v.status === 'bloqueado' && !v.status_reason) {
      ctx.addIssue({ code: 'custom', path: ['status_reason'], message: 'Informe o motivo do bloqueio.' })
    }
  })

export type DriverInput = z.input<typeof driverSchema>
export type DriverData = z.output<typeof driverSchema>

/** Campos de cada etapa do formulário (validação por etapa). */
export const DRIVER_STEPS = [
  { title: 'Dados pessoais', fields: ['full_name', 'cpf', 'rg', 'rg_issuer', 'birth_date', 'marital_status'] },
  { title: 'Contato e endereço', fields: ['mobile_phone', 'whatsapp', 'email', 'address_zip', 'address_street', 'address_number', 'address_complement', 'address_district', 'address_city', 'address_state'] },
  { title: 'CNH', fields: ['cnh_number', 'cnh_category', 'cnh_expiry_date', 'cnh_ear'] },
  { title: 'Profissional', fields: ['apps', 'experience_years', 'status', 'status_reason', 'notes'] },
] as const satisfies readonly { title: string; fields: readonly (keyof DriverInput)[] }[]
