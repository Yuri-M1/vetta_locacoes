/** Formatação dos resultados da simulação (os valores vêm calculados do banco). */

export function formatPercent(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`
}

/** "3 anos e 6 meses", "1 ano", "8 meses". */
export function durationLabel(months: number): string {
  const years = Math.floor(months / 12)
  const rest = months % 12
  const y = years === 1 ? '1 ano' : `${years} anos`
  const m = rest === 1 ? '1 mês' : `${rest} meses`
  if (years === 0) return m
  return rest === 0 ? y : `${y} e ${m}`
}

/** Payback: "42º mês" + duração; sem payback quando o lucro mensal não é positivo. */
export function paybackLabel(months: number | null | undefined): { value: string; detail: string } {
  if (!months || months <= 0) return { value: 'Sem payback', detail: 'O lucro mensal não é positivo: o investimento não se paga.' }
  return { value: `${months}º mês`, detail: `O lucro acumulado alcança o valor de compra em ${durationLabel(months)}.` }
}

/** Número com vírgula para os campos do formulário ("2", "2,5", "1,00"). */
export function toDecimalInput(value: number | string | null | undefined, digits?: number): string {
  if (value === null || value === undefined || value === '') return ''
  const n = typeof value === 'string' ? Number(value) : value
  if (!Number.isFinite(n)) return ''
  return digits === undefined
    ? String(n).replace('.', ',')
    : n.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false })
}

/** Normaliza para busca: minúsculas, sem acentos. */
export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Todas as palavras da busca aparecem no nome (ordem livre). */
export function matchesAllWords(name: string, query: string): boolean {
  const words = normalizeSearch(query).split(/[^a-z0-9.]+/).filter(Boolean)
  if (!words.length) return true
  const target = normalizeSearch(name)
  return words.every((w) => target.includes(w))
}

/**
 * Separa a marca do texto digitado no modelo ("Toyota Corolla XEi 2022" → marca Toyota, busca
 * "corolla xei"). O ano de 4 dígitos sai da busca. Marca reconhecida por uma palavra do nome dela.
 */
export function splitBrandQuery(text: string, brands: { code: string; name: string }[]): { brand: string | null; query: string } {
  const words = text.split(/\s+/).filter((w) => w && !/^(19|20)\d{2}$/.test(w))
  for (const [i, word] of words.entries()) {
    const w = normalizeSearch(word)
    if (w.length < 2) continue
    const brand = brands.find((b) => normalizeSearch(b.name).split(/[^a-z0-9]+/).includes(w))
    if (brand) return { brand: brand.code, query: words.filter((_, j) => j !== i).join(' ') }
  }
  return { brand: null, query: words.join(' ') }
}
