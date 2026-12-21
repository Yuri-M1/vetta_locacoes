// Períodos de análise (filtros de financeiro e relatórios). Datas 'AAAA-MM-DD', sem fuso.

export type Period = { from: string; to: string; preset: PeriodPreset }

export const PERIOD_PRESETS = [
  { value: 'mes', label: 'Este mês' },
  { value: 'mes_anterior', label: 'Mês anterior' },
  { value: '30d', label: 'Últimos 30 dias' },
  { value: '90d', label: 'Últimos 90 dias' },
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
    case 'ano':
      return { from: iso(y, 1, 1), to: iso(y, 12, 31) }
    case '12m':
      return { from: iso(y, m - 11, 1), to: iso(y, m + 1, 0) }
  }
}

/** Lê o período dos parâmetros da URL (`periodo`, `de`, `ate`), com padrão "este mês". */
export function parsePeriod(sp: { periodo?: string; de?: string; ate?: string }, today: string, fallback: Exclude<PeriodPreset, 'personalizado'> = 'mes'): Period {
  const preset = PERIOD_PRESETS.some((p) => p.value === sp.periodo) ? (sp.periodo as PeriodPreset) : null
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

export function periodLabel(period: Period): string {
  const fmt = (d: string) => d.split('-').reverse().join('/')
  const preset = PERIOD_PRESETS.find((p) => p.value === period.preset)
  return period.preset === 'personalizado' || !preset ? `${fmt(period.from)} a ${fmt(period.to)}` : `${preset.label} (${fmt(period.from)} a ${fmt(period.to)})`
}
