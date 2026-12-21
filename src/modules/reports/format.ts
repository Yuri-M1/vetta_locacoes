import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import type { Cell, Column } from './types'

/** Texto de uma célula conforme o tipo da coluna (tela e PDF). */
export function formatCell(c: Column, v: Cell | undefined): string {
  if (v === null || v === undefined || v === '') return ''
  switch (c.type) {
    case 'money':
      return formatBRL(Number(v))
    case 'date':
      return formatDate(String(v))
    case 'int':
      return Number(v).toLocaleString('pt-BR')
    case 'percent':
      return `${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
    default:
      return String(v)
  }
}
