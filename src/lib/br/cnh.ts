import { onlyDigits } from './cpf'

export const CNH_CATEGORIES = ['B', 'AB', 'C', 'AC', 'D', 'AD', 'E', 'AE', 'A'] as const
export type CnhCategory = (typeof CNH_CATEGORIES)[number]

/** Categorias que permitem dirigir automóvel (exigência para aplicativos). */
export const CAR_CATEGORIES: readonly CnhCategory[] = ['B', 'AB', 'C', 'AC', 'D', 'AD', 'E', 'AE']

/**
 * Número de registro da CNH: 11 dígitos. Validamos apenas o formato — há variações
 * históricas no cálculo do dígito verificador e um falso negativo impediria o cadastro.
 */
export function isValidCnhNumber(value: string): boolean {
  const d = onlyDigits(value)
  return d.length === 11 && !/^(\d)\1{10}$/.test(d)
}

export type ExpiryState = 'vencida' | 'vencendo' | 'ok'

/** Situação de um vencimento ('AAAA-MM-DD') em relação a hoje (também 'AAAA-MM-DD'). */
export function expiryState(date: string | null | undefined, today: string, alertDays: number): ExpiryState | null {
  if (!date) return null
  if (date < today) return 'vencida'
  return date <= addDaysISO(today, alertDays) ? 'vencendo' : 'ok'
}

export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return dt.toISOString().slice(0, 10)
}

/** Dias entre duas datas 'AAAA-MM-DD' (b − a). */
export function daysBetween(a: string, b: string): number {
  const toUTC = (s: string) => {
    const [y, m, d] = s.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((toUTC(b) - toUTC(a)) / 86_400_000)
}
