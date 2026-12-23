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

/** Dados do cálculo oficial usados na comparação de patrimônio (locação × aplicação). */
export type WealthMetrics = {
  payback_months: number | null
  payback_vehicle_value: number | null
  payback_rental_wealth: number | null
  payback_benchmark_wealth: number | null
  payback_wealth_diff: number | null
  wealth_lead_month: number | null
  wealth_overtake_month: number | null
  depreciation_annual_pct: number | null
  benchmark_rate: number | null
}

/** Horizonte máximo da busca dos meses de virada (igual ao do banco). */
export const WEALTH_HORIZON_MONTHS = 120

/**
 * Explica a comparação de patrimônio em frases: o que se tem no payback (capital de volta + veículo
 * depreciado) contra o capital aplicado, e em que meses a locação passa a aplicação e é alcançada.
 */
export function wealthNarrative(m: WealthMetrics, purchase: number, money: (v: number) => string): string[] {
  const lines: string[] = []
  const rate = formatPercent(m.benchmark_rate)
  if (m.payback_months && m.payback_vehicle_value != null && m.payback_rental_wealth != null && m.payback_benchmark_wealth != null) {
    lines.push(
      `No payback (mês ${m.payback_months}, ${durationLabel(m.payback_months)}), o aluguel já devolveu os ${money(purchase)} investidos ` +
        `e você ainda tem o veículo, que vale cerca de ${money(m.payback_vehicle_value)} com desvalorização de ${formatPercent(m.depreciation_annual_pct)} ao ano.`,
      `Patrimônio da locação: ${money(m.payback_rental_wealth)}. Os mesmos ${money(purchase)} aplicados a ${rate} ao mês somariam ${money(m.payback_benchmark_wealth)}.`,
    )
  } else {
    lines.push('Sem payback: o aluguel não devolve o capital investido, e o patrimônio da locação depende cada vez mais do valor do veículo, que se desvaloriza.')
  }
  const lead = m.wealth_lead_month
  const overtake = m.wealth_overtake_month
  const years = WEALTH_HORIZON_MONTHS / 12
  if (!lead) {
    lines.push(`A aplicação fica à frente da locação durante todos os ${years} anos analisados.`)
  } else if (overtake) {
    const from = lead === 1 ? 'desde o 1º mês' : `a partir do mês ${lead}`
    lines.push(
      `A locação fica à frente ${from} até o mês ${overtake - 1}. No mês ${overtake} (${durationLabel(overtake)}), a aplicação a ultrapassa: ` +
        'os juros compostos rendem sobre os próprios juros, enquanto o aluguel soma o mesmo lucro todo mês e o veículo continua perdendo valor.',
    )
  } else {
    const from = lead === 1 ? 'desde o 1º mês' : `a partir do mês ${lead}`
    lines.push(`A locação fica à frente ${from} e continua assim por pelo menos ${years} anos.`)
  }
  return lines
}

/** Meses mostrados na tabela de patrimônio: payback, virada e cada ano, dentro do horizonte. */
export function wealthMilestones(lastMonth: number, payback: number | null, overtake: number | null): number[] {
  const set = new Set<number>()
  for (let m = 12; m <= lastMonth; m += 12) set.add(m)
  if (payback && payback <= lastMonth) set.add(payback)
  if (overtake && overtake <= lastMonth) set.add(overtake)
  return [...set].sort((a, b) => a - b)
}

/** Horizonte padrão do detalhe: um ano depois do payback e da virada (mínimo 2 anos, máximo 10). */
export function defaultHorizon(payback: number | null, overtake: number | null): number {
  const last = Math.max(payback ?? 36, overtake ?? 0)
  return Math.min(WEALTH_HORIZON_MONTHS, Math.max(24, Math.ceil((last + 12) / 12) * 12))
}
