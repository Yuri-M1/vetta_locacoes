// Períodos de análise (filtros de financeiro e relatórios). Datas 'AAAA-MM-DD', sem fuso.

export type Period = { from: string; to: string; preset: PeriodPreset }

export const PERIOD_PRESETS = [
  { value: 'mes', label: 'Este mês' },
  { value: 'mes_anterior', label: 'Mês anterior' },
  { value: '30d', label: 'Últimos 30 dias' },
  { value: '90d', label: 'Últimos 90 dias' },
  { value: '3m', label: 'Últimos 3 meses' },
  { value: '6m', label: 'Últimos 6 meses' },
  { value: 'ano', label: 'Este ano' },
  { value: '12m', label: 'Últimos 12 meses' },
  { value: 'personalizado', label: 'Personalizado' },
] as const

export type PeriodPreset = (typeof PERIOD_PRESETS)[number]['value']

const ISO = /^\d{4}-\d{2}-\d{2}$/

function parts(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return { y, m, d }
}
function iso(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10)
}
export function addDays(date: string, days: number) {
  const { y, m, d } = parts(date)
  return iso(y, m, d + days)
}
export function isValidISODate(value: string | undefined | null): value is string {
  if (!value || !ISO.test(value)) return false
  const { y, m, d } = parts(value)
  return iso(y, m, d) === value && y >= 2000 && y <= 2100
}

/** Intervalo de um período pré-definido em relação a hoje. */
export function presetRange(preset: Exclude<PeriodPreset, 'personalizado'>, today: string): { from: string; to: string } {
  const { y, m } = parts(today)
  switch (preset) {
    case 'mes':
      return { from: iso(y, m, 1), to: iso(y, m + 1, 0) }
    case 'mes_anterior':
      return { from: iso(y, m - 1, 1), to: iso(y, m, 0) }
    case '30d':
      return { from: addDays(today, -29), to: today }
    case '90d':
      return { from: addDays(today, -89), to: today }
    case '3m':
      return { from: iso(y, m - 2, 1), to: iso(y, m + 1, 0) }
    case '6m':
      return { from: iso(y, m - 5, 1), to: iso(y, m + 1, 0) }
    case 'ano':
      return { from: iso(y, 1, 1), to: iso(y, 12, 31) }
    case '12m':
      return { from: iso(y, m - 11, 1), to: iso(y, m + 1, 0) }
  }
}

/** Períodos oferecidos no dashboard (spec §13.2). */
export const DASHBOARD_PRESETS = ['mes', 'mes_anterior', '3m', '6m', 'ano', 'personalizado'] as const satisfies readonly PeriodPreset[]

/**
 * Lê o período dos parâmetros da URL (`periodo`, `de`, `ate`), com padrão "este mês".
 * `allowed` restringe os períodos aceitos (os demais caem no padrão).
 */
export function parsePeriod(
  sp: { periodo?: string; de?: string; ate?: string },
  today: string,
  fallback: Exclude<PeriodPreset, 'personalizado'> = 'mes',
  allowed: readonly PeriodPreset[] = PERIOD_PRESETS.map((p) => p.value),
): Period {
  const preset = allowed.includes(sp.periodo as PeriodPreset) ? (sp.periodo as PeriodPreset) : null
  if (preset === 'personalizado' || (!preset && (sp.de || sp.ate))) {
    if (isValidISODate(sp.de) && isValidISODate(sp.ate) && sp.de <= sp.ate) {
      // Limite de 10 anos, o mesmo do banco.
      const to = sp.ate > addDays(sp.de, 3660) ? addDays(sp.de, 3660) : sp.ate
      return { from: sp.de, to, preset: 'personalizado' }
    }
  }
  const p = preset && preset !== 'personalizado' ? preset : fallback
  return { ...presetRange(p, today), preset: p }
}

/** Primeiro dia de cada mês entre duas datas ('AAAA-MM-01'), inclusive. */
export function monthsBetween(from: string, to: string): string[] {
  const a = parts(from)
  const b = parts(to)
  const out: string[] = []
  for (let i = 0; i <= (b.y - a.y) * 12 + (b.m - a.m); i++) out.push(iso(a.y, a.m + i, 1))
  return out
}

/** Mês por extenso abreviado: '2026-12-01' → 'dez/26'. */
export function monthLabel(month: string, long = false): string {
  const NAMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  const { y, m } = parts(month)
  return long ? `${NAMES[m - 1]}/${y}` : `${NAMES[m - 1]}/${String(y).slice(2)}`
}

export function periodLabel(period: Period): string {
  const fmt = (d: string) => d.split('-').reverse().join('/')
  const preset = PERIOD_PRESETS.find((p) => p.value === period.preset)
  return period.preset === 'personalizado' || !preset ? `${fmt(period.from)} a ${fmt(period.to)}` : `${preset.label} (${fmt(period.from)} a ${fmt(period.to)})`
}

/**
 * Janela dos gráficos de evolução mensal: o próprio período quando ele cobre pelo menos
 * `minMonths` meses; senão, os `fallbackMonths` meses que terminam no fim do período
 * (uma "evolução" de um único ponto não informa nada).
 */
export function chartWindow(period: { from: string; to: string }, minMonths = 3, fallbackMonths = 6) {
  if (monthsBetween(period.from, period.to).length >= minMonths) return { from: period.from, to: period.to, extended: false }
  const { y, m } = parts(period.to)
  return { from: iso(y, m - (fallbackMonths - 1), 1), to: period.to, extended: true }
}

// --- Fluxo previsto × realizado (semana a semana ou mês a mês) ----------------------

export type FlowGrain = 'semana' | 'mes'

/** Segunda-feira da semana de uma data (semanas de segunda a domingo, como no banco). */
export function weekStart(date: string): string {
  const { y, m, d } = parts(date)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 = domingo
  return iso(y, m, d - ((dow + 6) % 7))
}

/**
 * Janela do fluxo: 6 semanas antes e 6 depois da semana atual (13 semanas) ou
 * 5 meses antes e 6 depois do mês atual (12 meses) — passado realizado e futuro previsto.
 */
export function flowWindow(grain: FlowGrain, today: string): { from: string; to: string; current: string } {
  if (grain === 'semana') {
    const monday = weekStart(today)
    return { from: addDays(monday, -42), to: addDays(monday, 48), current: monday }
  }
  const { y, m } = parts(today)
  return { from: iso(y, m - 5, 1), to: iso(y, m + 7, 0), current: iso(y, m, 1) }
}

/** Rótulo curto do período no eixo: semana '16/12', mês 'dez/26'. */
export function flowLabel(grain: FlowGrain, start: string): string {
  return grain === 'semana' ? start.slice(8, 10) + '/' + start.slice(5, 7) : monthLabel(start)
}

/** Título do período (tooltip e tabela): 'Semana de 16/12 a 22/12' ou 'dez/2026'. */
export function flowTitle(grain: FlowGrain, start: string, end: string): string {
  const dm = (d: string) => d.slice(8, 10) + '/' + d.slice(5, 7)
  return grain === 'semana' ? `${dm(start)} a ${dm(end)}` : monthLabel(start, true)
}
