import { TZDate } from '@date-fns/tz'
import { format, isValid, parse } from 'date-fns'
import { ptBR } from 'date-fns/locale'

export const TIMEZONE = 'America/Sao_Paulo'

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/**
 * Formata para DD/MM/AAAA.
 * - Strings 'AAAA-MM-DD' (colunas `date` do Postgres) são formatadas sem conversão
 *   de fuso, para não "voltar um dia".
 * - Timestamps são convertidos para America/Sao_Paulo.
 */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return ''
  if (typeof value === 'string' && DATE_ONLY.test(value)) {
    const [y, m, d] = value.split('-')
    return `${d}/${m}/${y}`
  }
  const date = new TZDate(typeof value === 'string' ? new Date(value) : value, TIMEZONE)
  return isValid(date) ? format(date, 'dd/MM/yyyy') : ''
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return ''
  const date = new TZDate(typeof value === 'string' ? new Date(value) : value, TIMEZONE)
  return isValid(date) ? format(date, "dd/MM/yyyy 'às' HH:mm") : ''
}

export function formatMonthYear(value: string | Date): string {
  const date = typeof value === 'string' && DATE_ONLY.test(value) ? parse(value, 'yyyy-MM-dd', new Date()) : new TZDate(new Date(value), TIMEZONE)
  return format(date, "MMM'/'yy", { locale: ptBR })
}

/** Data de hoje em São Paulo no formato 'AAAA-MM-DD'. */
export function todayISO(): string {
  return format(TZDate.tz(TIMEZONE), 'yyyy-MM-dd')
}

/** Converte 'DD/MM/AAAA' em 'AAAA-MM-DD'. Retorna null se inválida. */
export function parseBRDate(value: string): string | null {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return null
  const date = parse(value, 'dd/MM/yyyy', new Date())
  if (!isValid(date) || format(date, 'dd/MM/yyyy') !== value) return null
  return format(date, 'yyyy-MM-dd')
}

/** Saudação conforme a hora em São Paulo. */
export function greeting(now: Date = new Date()): string {
  const hour = new TZDate(now, TIMEZONE).getHours()
  if (hour < 12) return 'Bom dia'
  if (hour < 18) return 'Boa tarde'
  return 'Boa noite'
}
