import type { Database } from '@/types/database'
import type { ReceivableSituation } from '@/lib/labels'

type Enums = Database['public']['Enums']

const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

/** Número de exibição da locação: LOC-000012. */
export function formatRentalNumber(n: number | null | undefined): string {
  return n ? `LOC-${String(n).padStart(6, '0')}` : '—'
}

/** Dia da semana de uma data 'AAAA-MM-DD' (sem fuso). */
export function weekdayOf(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
}

/** Recorrência legível a partir do primeiro vencimento. */
export function recurrenceLabel(period: Enums['billing_period'], firstDue: string | null | undefined): string {
  if (!firstDue || !/^\d{4}-\d{2}-\d{2}$/.test(firstDue)) return ''
  if (period === 'semanal') {
    const w = weekdayOf(firstDue)
    return `${w === 'sábado' || w === 'domingo' ? 'Todo' : 'Toda'} ${w}`
  }
  const day = Number(firstDue.slice(8, 10))
  return day >= 29 ? `Todo dia ${day} (ou o último dia do mês)` : `Todo dia ${day}`
}

/**
 * Último dia permitido para o primeiro vencimento — e o padrão: o dia seguinte ao fim do
 * primeiro período completo (pagamento após o uso: semanal iniciada hoje vence daqui a 7 dias).
 */
export function lastFirstDueDate(start: string, period: Enums['billing_period']): string {
  const [y, m, d] = start.split('-').map(Number)
  const end =
    period === 'semanal'
      ? new Date(Date.UTC(y, m - 1, d + 7))
      : (() => {
          // mesmo comportamento do PostgreSQL: + 1 mês com ajuste ao fim do mês
          const target = new Date(Date.UTC(y, m, 1))
          const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
          target.setUTCDate(Math.min(d, lastDay))
          return target
        })()
  return end.toISOString().slice(0, 10)
}

export function receivableSituation(status: Enums['receivable_status'], dueDate: string, today: string): ReceivableSituation {
  return (status === 'em_aberto' || status === 'parcialmente_pago') && dueDate < today ? 'vencido' : status
}

export const OPEN_RENTAL_STATUSES = ['pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado', 'ativa', 'suspensa'] as const
export const PRE_ACTIVE_STATUSES = ['pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado'] as const

export function isPreActive(status: Enums['rental_status']): boolean {
  return (PRE_ACTIVE_STATUSES as readonly string[]).includes(status)
}
export function isRunning(status: Enums['rental_status']): boolean {
  return status === 'ativa' || status === 'suspensa'
}
export function isOpenRental(status: Enums['rental_status']): boolean {
  return (OPEN_RENTAL_STATUSES as readonly string[]).includes(status)
}
