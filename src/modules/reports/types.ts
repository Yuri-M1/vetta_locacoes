import { parsePeriod, type Period } from '@/lib/periods'

export const REPORT_TYPES = {
  resumo: { label: 'Resumo financeiro (competência × caixa)', filters: ['veiculo', 'motorista', 'locacao'] },
  veiculos: { label: 'Resultado por veículo', filters: ['veiculo'] },
  receber: { label: 'Contas a receber', filters: ['veiculo', 'motorista', 'locacao', 'situacao'] },
  recebimentos: { label: 'Recebimentos', filters: ['veiculo', 'motorista', 'locacao', 'situacao'] },
  despesas: { label: 'Despesas (manutenção e operacionais)', filters: ['veiculo', 'categoria', 'situacao'] },
  manutencao_categorias: { label: 'Manutenção por categoria', filters: ['veiculo'] },
  caucoes: { label: 'Cauções', filters: ['veiculo', 'motorista', 'locacao', 'situacao'] },
  vistorias: { label: 'Vistorias', filters: ['veiculo', 'motorista', 'locacao', 'situacao'] },
} as const

export type ReportType = keyof typeof REPORT_TYPES
export type ReportFilterKey = 'veiculo' | 'motorista' | 'locacao' | 'categoria' | 'situacao'

export const REPORT_SITUATIONS: Partial<Record<ReportType, { value: string; label: string }[]>> = {
  receber: [
    { value: 'abertas', label: 'Em aberto (a vencer e vencidas)' },
    { value: 'vencidas', label: 'Vencidas' },
    { value: 'pagas', label: 'Pagas' },
    { value: 'canceladas', label: 'Canceladas' },
  ],
  recebimentos: [{ value: 'estornados', label: 'Somente estornados' }],
  despesas: [
    { value: 'pendente', label: 'A pagar' },
    { value: 'pago', label: 'Pagas' },
    { value: 'cancelado', label: 'Canceladas' },
  ],
  caucoes: [
    { value: 'a_receber', label: 'A receber' },
    { value: 'com_saldo', label: 'Com saldo em poder da locadora' },
    { value: 'a_devolver', label: 'A devolver (locações encerradas)' },
  ],
  vistorias: [
    { value: 'concluidas', label: 'Concluídas' },
    { value: 'com_avarias', label: 'Concluídas com avarias' },
    { value: 'andamento', label: 'Em andamento' },
    { value: 'canceladas', label: 'Canceladas' },
  ],
}

export type ColumnType = 'text' | 'money' | 'date' | 'int' | 'percent'
export type Column = { key: string; label: string; type: ColumnType; total?: boolean; width?: number }
export type Cell = string | number | null
export type Dataset = {
  title: string
  columns: Column[]
  rows: Record<string, Cell>[]
  totals: Record<string, number> | null
  notes: string[]
  truncated: boolean
}

export type ReportFilters = {
  type: ReportType
  period: Period
  vehicleId?: string
  driverId?: string
  rentalNumber?: number
  category?: string
  situation?: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Lê os filtros da URL, descartando valores inválidos. */
export function parseReportFilters(sp: Record<string, string | undefined>, today: string): ReportFilters {
  const type = (Object.keys(REPORT_TYPES) as ReportType[]).includes(sp.relatorio as ReportType) ? (sp.relatorio as ReportType) : 'resumo'
  const allowed = REPORT_TYPES[type].filters as readonly string[]
  const rentalNumber = Number((sp.locacao ?? '').replace(/\D/g, ''))
  const situations = REPORT_SITUATIONS[type]?.map((s) => s.value) ?? []
  const category = sp.categoria && (/^e:[a-z_]{2,40}$/.test(sp.categoria) || /^m:[0-9a-f-]{36}$/i.test(sp.categoria)) ? sp.categoria : undefined
  return {
    type,
    period: parsePeriod({ periodo: sp.periodo, de: sp.de, ate: sp.ate }, today),
    vehicleId: allowed.includes('veiculo') && sp.veiculo && UUID.test(sp.veiculo) ? sp.veiculo : undefined,
    driverId: allowed.includes('motorista') && sp.motorista && UUID.test(sp.motorista) ? sp.motorista : undefined,
    rentalNumber: allowed.includes('locacao') && rentalNumber > 0 && rentalNumber < 10_000_000 ? rentalNumber : undefined,
    category: allowed.includes('categoria') ? category : undefined,
    situation: allowed.includes('situacao') && sp.situacao && situations.includes(sp.situacao) ? sp.situacao : undefined,
  }
}

export function reportQueryString(f: ReportFilters, extra: Record<string, string> = {}): string {
  const sp = new URLSearchParams({ relatorio: f.type, periodo: f.period.preset })
  if (f.period.preset === 'personalizado') {
    sp.set('de', f.period.from)
    sp.set('ate', f.period.to)
  }
  if (f.vehicleId) sp.set('veiculo', f.vehicleId)
  if (f.driverId) sp.set('motorista', f.driverId)
  if (f.rentalNumber) sp.set('locacao', String(f.rentalNumber))
  if (f.category) sp.set('categoria', f.category)
  if (f.situation) sp.set('situacao', f.situation)
  for (const [k, v] of Object.entries(extra)) sp.set(k, v)
  return sp.toString()
}

/** Soma em centavos (evita erro de arredondamento de ponto flutuante). */
export function sumMoney(values: (number | null | undefined)[]): number {
  return values.reduce<number>((acc, v) => acc + Math.round(Number(v ?? 0) * 100), 0) / 100
}
