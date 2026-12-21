import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { normalizePlate } from '@/lib/br/vehicle'
import { normalizeSearch } from '@/lib/search'
import { INSPECTIONS_BUCKET, INSPECTIONS_PAGE_SIZE, type Checklist, type InspectionKind, type InspectionStatus } from './config'

const SIGNED_URL_SECONDS = 600
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

const LIST_COLUMNS =
  'id, number, kind, status, performed_at, odometer_km, fuel_level, checklist, rental_id, ' +
  'rental:rentals!inner(number), driver:drivers!inner(id, full_name, search_name), vehicle:vehicles!inner(id, plate, brand, model)'

export type InspectionListItem = {
  id: string
  number: number
  kind: InspectionKind
  status: InspectionStatus
  performed_at: string
  odometer_km: number | null
  fuel_level: number | null
  checklist: Checklist
  rental_id: string
  rental: { number: number }
  driver: { id: string; full_name: string }
  vehicle: { id: string; plate: string; brand: string; model: string }
}

export type InspectionFilter = 'andamento' | 'concluidas' | 'canceladas' | 'todas'

export async function listInspections({ q, filter, kind, page }: { q?: string; filter: InspectionFilter; kind?: InspectionKind; page: number }) {
  const supabase = await createClient()
  let query = supabase.from('inspections').select(LIST_COLUMNS, { count: 'exact' })
  const term = q?.trim()
  if (term) {
    const digits = term.replace(/\D/g, '')
    if (/^vis-?\d+$/i.test(term) || (digits && digits === term && digits.length <= 6)) query = query.eq('number', Number(digits))
    else if (/^[a-z]{3}-?\d[a-z0-9]\d{2}$/i.test(term)) query = query.eq('vehicle.plate', normalizePlate(term))
    else query = query.ilike('driver.search_name', `%${normalizeSearch(term)}%`)
  }
  if (filter === 'andamento') query = query.eq('status', 'rascunho')
  else if (filter === 'concluidas') query = query.eq('status', 'concluida')
  else if (filter === 'canceladas') query = query.eq('status', 'cancelada')
  if (kind) query = query.eq('kind', kind)
  const from = (page - 1) * INSPECTIONS_PAGE_SIZE
  const { data, count, error } = await query.order('performed_at', { ascending: false }).range(from, from + INSPECTIONS_PAGE_SIZE - 1)
  if (error) throw error
  return { rows: (data ?? []) as unknown as InspectionListItem[], total: count ?? 0 }
}

export type InspectionPhoto = {
  id: string
  kind: string
  caption: string | null
  sha256: string
  storage_path: string
  thumb_path: string | null
  created_at: string
  url: string | null
  thumbUrl: string | null
}

export type InspectionDetail = Awaited<ReturnType<typeof getInspection>>

/** Vistoria com vínculos e fotos (URLs assinadas temporárias, só para quem tem acesso pela RLS). */
export async function getInspection(id: string, { signed = true }: { signed?: boolean } = {}) {
  if (!isUuid(id)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('inspections')
    .select(`*,
      rental:rentals!inner(id, number, status, start_date, expected_end_date, actual_end_date),
      driver:drivers!inner(id, full_name, cpf, cnh_number),
      vehicle:vehicles!inner(id, plate, brand, model, color, model_year, renavam),
      contract:contracts(id, number, status),
      creator:profiles!inspections_created_by_fkey(full_name),
      finisher:profiles!inspections_finished_by_fkey(full_name),
      canceler:profiles!inspections_canceled_by_fkey(full_name),
      photos:inspection_photos(id, kind, caption, sha256, storage_path, thumb_path, created_at)`)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null

  const photos = [...(data.photos ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const urls = new Map<string, string>()
  if (signed && photos.length) {
    const paths = photos.flatMap((p) => [p.storage_path, p.thumb_path]).filter((p): p is string => Boolean(p))
    const { data: s } = await supabase.storage.from(INSPECTIONS_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS)
    for (const item of s ?? []) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl)
  }
  return {
    ...data,
    checklist: (data.checklist ?? {}) as Checklist,
    photos: photos.map((p) => ({ ...p, url: urls.get(p.storage_path) ?? null, thumbUrl: p.thumb_path ? (urls.get(p.thumb_path) ?? null) : null })) as InspectionPhoto[],
  }
}

/** Vistorias de uma locação (todas as situações), da mais recente para a mais antiga. */
export async function getRentalInspections(rentalId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('inspections')
    .select('id, number, kind, status, performed_at, odometer_km, fuel_level, vehicle_id, vehicle:vehicles!inner(plate, brand, model)')
    .eq('rental_id', rentalId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

/** Par entrega/devolução concluídas de uma locação e veículo (para comparação). */
export async function getInspectionPair(rentalId: string, vehicleId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('inspections')
    .select('id, kind')
    .eq('rental_id', rentalId)
    .eq('vehicle_id', vehicleId)
    .eq('status', 'concluida')
  if (error) throw error
  return {
    delivery: data?.find((i) => i.kind === 'entrega')?.id ?? null,
    ret: data?.find((i) => i.kind === 'devolucao')?.id ?? null,
  }
}

/** Locações que podem receber vistoria agora (para "Nova vistoria"). */
export async function listInspectableRentals() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('rentals')
    .select('id, number, status, vehicle_id, driver:drivers!inner(full_name), vehicle:vehicles!inner(plate, brand, model)')
    .in('status', ['pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado', 'ativa', 'suspensa', 'encerrada'])
    .order('number', { ascending: false })
    .limit(200)
  if (error) throw error
  return data ?? []
}

export async function inspectionCounts() {
  const supabase = await createClient()
  const head = { count: 'exact' as const, head: true }
  const [draft, done] = await Promise.all([
    supabase.from('inspections').select('id', head).eq('status', 'rascunho'),
    supabase.from('inspections').select('id', head).eq('status', 'concluida'),
  ])
  return { draft: draft.count ?? 0, done: done.count ?? 0 }
}
