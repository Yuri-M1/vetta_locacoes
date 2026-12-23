import type { Database } from '@/types/database'

type Enums = Database['public']['Enums']
export type InspectionKind = Enums['inspection_kind']
export type InspectionStatus = Enums['inspection_status']
export type InspectionCondition = Enums['inspection_condition']
export type InspectionPhotoKind = Enums['inspection_photo_kind']

/*
 * Listas fechadas da vistoria. Espelham as funções private.inspection_* da migration
 * 20261226000200_vistorias.sql (o teste unitário confere que continuam iguais).
 */

export const INSPECTION_KINDS: Record<InspectionKind, string> = {
  entrega: 'Entrega',
  devolucao: 'Devolução',
}

export const INSPECTION_STATUS: Record<InspectionStatus, { label: string; tone: 'neutral' | 'positive' | 'negative' | 'warning' | 'info' | 'signal' }> = {
  rascunho: { label: 'Em andamento', tone: 'warning' },
  concluida: { label: 'Concluída', tone: 'positive' },
  cancelada: { label: 'Cancelada', tone: 'neutral' },
}

export const CONDITIONS: Record<InspectionCondition, string> = {
  otimo: 'Ótimo',
  bom: 'Bom',
  regular: 'Regular',
  ruim: 'Ruim',
}

/** Fotos guiadas: ordem de captura sugerida ao redor do veículo. */
export const PHOTO_KINDS: { kind: InspectionPhotoKind; label: string; hint: string; required: boolean }[] = [
  { kind: 'frente', label: 'Frente', hint: 'Veículo inteiro, de frente, com a placa legível.', required: true },
  { kind: 'lateral_direita', label: 'Lateral direita', hint: 'De ponta a ponta, do lado do passageiro.', required: true },
  { kind: 'traseira', label: 'Traseira', hint: 'Veículo inteiro, por trás, com a placa legível.', required: true },
  { kind: 'lateral_esquerda', label: 'Lateral esquerda', hint: 'De ponta a ponta, do lado do motorista.', required: true },
  { kind: 'para_brisa', label: 'Para-brisa', hint: 'Vidro inteiro, procurando trincas e pontos.', required: true },
  { kind: 'pneus', label: 'Pneus', hint: 'Banda de rodagem e rodas (uma foto por pneu, se possível).', required: true },
  { kind: 'interior', label: 'Interior', hint: 'Bancos, forração e porta-malas.', required: true },
  { kind: 'painel', label: 'Painel', hint: 'Painel ligado: quilometragem, combustível e luzes de alerta.', required: true },
  { kind: 'avaria', label: 'Detalhes de avarias', hint: 'Aproxime de cada avaria e descreva na legenda.', required: false },
]

export const REQUIRED_PHOTOS = PHOTO_KINDS.filter((p) => p.required).map((p) => p.kind)
export const PHOTO_LABELS = Object.fromEntries(PHOTO_KINDS.map((p) => [p.kind, p.label])) as Record<InspectionPhotoKind, string>

export const CHECKLIST_ITEMS = [
  { key: 'lataria', label: 'Lataria' },
  { key: 'pintura', label: 'Pintura' },
  { key: 'vidros', label: 'Vidros' },
  { key: 'farois', label: 'Faróis e lanternas' },
  { key: 'pneus', label: 'Pneus e rodas' },
  { key: 'retrovisores', label: 'Retrovisores' },
  { key: 'bancos', label: 'Bancos e forração' },
  { key: 'painel', label: 'Painel e luzes de alerta' },
  { key: 'ar_condicionado', label: 'Ar-condicionado' },
  { key: 'limpeza', label: 'Limpeza' },
] as const
export type ChecklistKey = (typeof CHECKLIST_ITEMS)[number]['key']
export type ChecklistEntry = { status: 'ok' | 'avaria'; note?: string }
export type Checklist = Partial<Record<ChecklistKey, ChecklistEntry>>

export const ACCESSORIES = [
  { key: 'estepe', label: 'Estepe' },
  { key: 'macaco', label: 'Macaco' },
  { key: 'chave_roda', label: 'Chave de roda' },
  { key: 'triangulo', label: 'Triângulo' },
  { key: 'documento', label: 'Documento (CRLV)' },
  { key: 'chave_reserva', label: 'Chave reserva' },
  { key: 'tapetes', label: 'Tapetes' },
  { key: 'carregador', label: 'Carregador veicular' },
  { key: 'suporte_celular', label: 'Suporte de celular' },
  { key: 'manual', label: 'Manual do proprietário' },
] as const
export type AccessoryKey = (typeof ACCESSORIES)[number]['key']
export const ACCESSORY_LABELS = Object.fromEntries(ACCESSORIES.map((a) => [a.key, a.label])) as Record<string, string>
export const CHECKLIST_LABELS = Object.fromEntries(CHECKLIST_ITEMS.map((c) => [c.key, c.label])) as Record<string, string>

/** Combustível em oitavos do tanque. */
export const FUEL_LEVELS = [
  { value: 0, label: 'Reserva' },
  { value: 1, label: '1/8' },
  { value: 2, label: '1/4' },
  { value: 3, label: '3/8' },
  { value: 4, label: '1/2' },
  { value: 5, label: '5/8' },
  { value: 6, label: '3/4' },
  { value: 7, label: '7/8' },
  { value: 8, label: 'Cheio' },
] as const

export function fuelLabel(level: number | null | undefined): string {
  if (level == null) return '—'
  return FUEL_LEVELS.find((f) => f.value === level)?.label ?? `${level}/8`
}

export function formatInspectionNumber(n: number | string): string {
  return `VIS-${String(n).padStart(6, '0')}`
}

/** Itens com avaria (para listagens, PDF e comparação). */
export function damagedItems(checklist: Checklist | null | undefined): { key: string; label: string; note: string }[] {
  if (!checklist) return []
  return CHECKLIST_ITEMS.filter((c) => checklist[c.key]?.status === 'avaria').map((c) => ({ key: c.key, label: c.label, note: checklist[c.key]?.note ?? '' }))
}

export type InspectionComparison = {
  kmDriven: number | null
  fuelDelta: number | null
  conditionChanged: boolean
  newDamages: { key: string; label: string; note: string }[]
  resolvedDamages: { key: string; label: string }[]
  missingAccessories: { key: string; label: string }[]
  extraAccessories: { key: string; label: string }[]
}

type ComparableInspection = {
  odometer_km: number | null
  fuel_level: number | null
  general_condition: InspectionCondition | null
  checklist: Checklist
  accessories: string[]
}

/** Diferenças entre a vistoria de entrega e a de devolução. */
export function compareInspections(delivery: ComparableInspection, ret: ComparableInspection): InspectionComparison {
  const before = new Set(damagedItems(delivery.checklist).map((d) => d.key))
  const after = damagedItems(ret.checklist)
  const afterKeys = new Set(after.map((d) => d.key))
  const accBefore = new Set(delivery.accessories)
  const accAfter = new Set(ret.accessories)
  return {
    kmDriven: delivery.odometer_km != null && ret.odometer_km != null ? ret.odometer_km - delivery.odometer_km : null,
    fuelDelta: delivery.fuel_level != null && ret.fuel_level != null ? ret.fuel_level - delivery.fuel_level : null,
    conditionChanged: delivery.general_condition !== ret.general_condition,
    newDamages: after.filter((d) => !before.has(d.key)),
    resolvedDamages: [...before].filter((k) => !afterKeys.has(k)).map((k) => ({ key: k, label: CHECKLIST_LABELS[k] ?? k })),
    missingAccessories: [...accBefore].filter((a) => !accAfter.has(a)).map((a) => ({ key: a, label: ACCESSORY_LABELS[a] ?? a })),
    extraAccessories: [...accAfter].filter((a) => !accBefore.has(a)).map((a) => ({ key: a, label: ACCESSORY_LABELS[a] ?? a })),
  }
}

export const INSPECTIONS_BUCKET = 'inspections'
export const INSPECTIONS_PAGE_SIZE = 20
