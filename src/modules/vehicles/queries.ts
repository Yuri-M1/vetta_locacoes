import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { addDaysISO } from '@/lib/br/cnh'
import { todayISO } from '@/lib/br/date'
import { normalizePlate } from '@/lib/br/vehicle'
import { normalizeSearch } from '@/lib/search'
import { getAlertDays } from '@/modules/drivers/queries'

export const VEHICLE_FILTERS = [
  { value: 'disponivel', label: 'Disponíveis' },
  { value: 'locado', label: 'Locados' },
  { value: 'em_manutencao', label: 'Em manutenção' },
  { value: 'indisponivel', label: 'Indisponíveis' },
  { value: 'vendido', label: 'Vendidos' },
  { value: 'docs_vencidos', label: 'Documentos vencidos' },
  { value: 'docs_vencendo', label: 'Documentos vencendo' },
] as const

export const PAGE_SIZE = 20
const DATE_COLUMNS = ['licensing_due_date', 'ipva_due_date', 'insurance_due_date'] as const

export async function listVehicles({ q, filter, type, page }: { q?: string; filter?: string; type?: string; page: number }) {
  const supabase = await createClient()
  const today = todayISO()
  const alertDays = await getAlertDays()
  const limit = addDaysISO(today, alertDays)

  let query = supabase
    .from('vehicles')
    .select('id, brand, model, version, model_year, color, plate, status, odometer_km, licensing_due_date, ipva_due_date, insurance_due_date, vehicle_types(name, base_kind)', { count: 'exact' })
    .is('deleted_at', null)

  const term = q?.trim()
  if (term) {
    // Fragmento de placa (letras e números, com dígito): busca na placa normalizada.
    const plate = normalizePlate(term)
    if (/^[A-Z0-9-\s]{3,8}$/i.test(term) && /\d/.test(term) && plate.length >= 3) query = query.like('plate', `%${plate}%`)
    else query = query.ilike('search_text', `%${normalizeSearch(term)}%`)
  }

  switch (filter) {
    case 'disponivel':
    case 'locado':
    case 'em_manutencao':
    case 'indisponivel':
    case 'vendido':
      query = query.eq('status', filter)
      break
    case 'docs_vencidos':
      // Datas geradas pelo servidor (não vêm da entrada do usuário).
      query = query.or(DATE_COLUMNS.map((c) => `${c}.lt.${today}`).join(','))
      break
    case 'docs_vencendo':
      query = query.or(DATE_COLUMNS.map((c) => `and(${c}.gte.${today},${c}.lte.${limit})`).join(','))
      break
  }
  if (type && /^[0-9a-f-]{36}$/i.test(type)) query = query.eq('vehicle_type_id', type)
  // Vendidos só aparecem no filtro próprio.
  if (filter !== 'vendido') query = query.neq('status', 'vendido')

  const from = (page - 1) * PAGE_SIZE
  const { data, count, error } = await query.order('brand').order('model').order('plate').range(from, from + PAGE_SIZE - 1)
  if (error) throw error
  return { vehicles: data ?? [], total: count ?? 0, today, alertDays }
}
