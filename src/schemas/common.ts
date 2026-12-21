import { z } from 'zod'
import { isValidCnpj, normalizeCnpj } from '@/lib/br/cnpj'
import { isValidCpf, onlyDigits } from '@/lib/br/cpf'
import { toE164 } from '@/lib/br/phone'
import { normalizeCep, UFS } from '@/lib/br/cep'
import { parseBRL } from '@/lib/br/money'

/**
 * Campos de formulário chegam como string. Estes construtores validam e
 * transformam para o formato gravado no banco (strings vazias viram null).
 */
export const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres.`)
    .transform((v) => (v === '' ? null : v))

export const requiredText = (label: string, max = 200) =>
  z.string().trim().min(1, `Informe ${label}.`).max(max, `Máximo de ${max} caracteres.`)

export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => v === '' || z.email().safeParse(v).success, 'E-mail inválido.')
  .transform((v) => (v === '' ? null : v))

export const optionalPhone = z
  .string()
  .trim()
  .refine((v) => v === '' || toE164(v) !== null, 'Telefone inválido.')
  .transform((v) => (v === '' ? null : toE164(v)))

export const optionalCep = z
  .string()
  .trim()
  .refine((v) => v === '' || normalizeCep(v).length === 8, 'CEP deve ter 8 dígitos.')
  .transform((v) => (v === '' ? null : normalizeCep(v)))

export const optionalUf = z
  .string()
  .trim()
  .toUpperCase()
  .refine((v) => v === '' || (UFS as readonly string[]).includes(v), 'UF inválida.')
  .transform((v) => (v === '' ? null : v))

export const requiredCnpj = z
  .string()
  .trim()
  .refine((v) => isValidCnpj(v), 'CNPJ inválido.')
  .transform(normalizeCnpj)

export const optionalCpfOrCnpj = z
  .string()
  .trim()
  .refine((v) => v === '' || isValidCpf(v) || isValidCnpj(v), 'CPF ou CNPJ inválido.')
  .transform((v) => (v === '' ? null : isValidCpf(v) ? onlyDigits(v) : normalizeCnpj(v)))

/** Percentual digitado como "2,00" ou "2.5". */
export const percent = (label: string) =>
  z
    .string()
    .trim()
    .transform((v) => Number(v.replace(',', '.')))
    .refine((n) => Number.isFinite(n) && n >= 0 && n <= 100, `${label}: informe um percentual entre 0 e 100.`)
    .transform((n) => Math.round(n * 100) / 100)

export const intInRange = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v) => Number(v))
    .refine((n) => Number.isInteger(n) && n >= min && n <= max, `${label}: informe um número entre ${min} e ${max}.`)

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const isRealDate = (v: string) => {
  if (!ISO_DATE.test(v)) return false
  const [y, m, d] = v.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 1900 && y <= 2200
}

/** Data de <input type="date"> ('AAAA-MM-DD'). */
export const requiredDate = (label: string) =>
  z.string().trim().min(1, `Informe ${label}.`).refine(isRealDate, 'Data inválida.')

export const optionalDate = z
  .string()
  .trim()
  .refine((v) => v === '' || isRealDate(v), 'Data inválida.')
  .transform((v) => (v === '' ? null : v))

/** Inteiro digitado (aceita "38.500"). */
export const optionalInt = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : Number(v.replace(/\./g, ''))))
    .refine((n) => n === null || (Number.isInteger(n) && n >= min && n <= max), `${label}: informe um número entre ${min} e ${max}.`)

export const requiredInt = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(1, `Informe ${label}.`)
    .transform((v) => Number(v.replace(/\./g, '')))
    .refine((n) => Number.isInteger(n) && n >= min && n <= max, `${label}: informe um número entre ${min} e ${max}.`)

/** Valor em reais digitado ("1.250,00"). */
export const optionalMoney = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === '') return null
    const n = parseBRL(v)
    if (n === null || n < 0) {
      ctx.addIssue({ code: 'custom', message: 'Valor inválido.' })
      return z.NEVER
    }
    return n
  })

export const enumOrNull = <T extends Record<string, unknown>>(values: T, message: string) =>
  z
    .string()
    .refine((v) => v === '' || v in values, message)
    .transform((v) => (v === '' ? null : (v as Extract<keyof T, string>)))

export const requiredEnum = <T extends Record<string, unknown>>(values: T, message: string) =>
  z.string().refine((v) => v in values, message).transform((v) => v as Extract<keyof T, string>)

/** Valor em reais obrigatório e positivo. */
export const requiredMoney = (label: string, max = 1_000_000) =>
  z
    .string()
    .trim()
    .min(1, `Informe ${label}.`)
    .transform((v, ctx) => {
      const n = parseBRL(v)
      if (n === null || n <= 0 || n > max) {
        ctx.addIssue({ code: 'custom', message: 'Valor inválido.' })
        return z.NEVER
      }
      return n
    })

/** Valor em reais opcional que vira 0 quando vazio. */
export const moneyOrZero = optionalMoney.transform((n) => n ?? 0)

/** Percentual opcional ("2,00"); vazio = não contratado. */
export const optionalPercent = (label: string, max: number) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === '') return null
      const n = Number(v.replace(',', '.'))
      if (!Number.isFinite(n) || n <= 0 || n > max) {
        ctx.addIssue({ code: 'custom', message: `${label}: informe um percentual entre 0,01 e ${String(max).replace('.', ',')}.` })
        return z.NEVER
      }
      return Math.round(n * 100) / 100
    })
