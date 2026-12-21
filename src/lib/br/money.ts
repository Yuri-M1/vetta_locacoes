/**
 * Valores monetários. No banco: numeric(14,2). No cliente, cálculos de exibição
 * usam centavos inteiros para evitar erros de ponto flutuante. Cálculos
 * financeiros oficiais são feitos no PostgreSQL.
 */
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brlCompact = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
})

export function formatBRL(value: number | string | null | undefined): string {
  const n = typeof value === 'string' ? Number(value) : value
  return brl.format(Number.isFinite(n) ? (n as number) : 0).replace(/\u00a0/g, ' ')
}

export function formatBRLCompact(value: number): string {
  return brlCompact.format(value).replace(/\u00a0/g, ' ')
}

export const toCents = (value: number): number => Math.round(value * 100)
export const fromCents = (cents: number): number => cents / 100

/** Interpreta "1.250,50", "1250,5", "R$ 1.250,50" ou "1250.50". Retorna null se inválido. */
export function parseBRL(input: string): number | null {
  const s = input.replace(/R\$|\s/g, '')
  if (!s) return null
  let normalized: string
  if (s.includes(',')) normalized = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) normalized = s.replace(/\./g, '')
  else normalized = s
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return null
  return Number(normalized)
}

/** Máscara de digitação: cada dígito entra pelos centavos ("125000" → "1.250,00"). */
export function maskMoneyInput(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13)
  if (!digits) return ''
  const cents = Number(digits)
  return (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Valor numérico no formato do campo de digitação ("1.250,00"); vazio para nulo. */
export function toMoneyInput(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return ''
  const n = typeof value === 'string' ? Number(value) : value
  return Number.isFinite(n) ? n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''
}
