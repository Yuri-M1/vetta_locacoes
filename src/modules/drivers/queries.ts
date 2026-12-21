import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { addDaysISO } from '@/lib/br/cnh'
import { onlyDigits } from '@/lib/br/cpf'
import { todayISO } from '@/lib/br/date'
import { normalizeSearch } from '@/lib/search'

export const DRIVER_FILTERS = [
  { value: 'ativo', label: 'Ativos' },
  { value: 'em_analise', label: 'Em análise' },
  { value: 'bloqueado', label: 'Bloqueados' },
  { value: 'inativo', label: 'Inativos' },
  { value: 'cnh_vencida', label: 'CNH vencida' },
  { value: 'cnh_vencendo', label: 'CNH vencendo' },
] as const

export const PAGE_SIZE = 20

export async function getAlertDays(): Promise<number> {
  const supabase = await createClient()
  const { data } = await supabase.from('company_settings').select('expiry_alert_days').eq('id', 1).single()
  return data?.expiry_alert_days ?? 30
}

export async function listDrivers({ q, filter, page }: { q?: string; filter?: string; page: number }) {
  const supabase = await createClient()
  const today = todayISO()
  const alertDays = await getAlertDays()

  let query = supabase
    .from('drivers')
    .select('id, full_name, cpf, mobile_phone, status, cnh_expiry_date, cnh_category, apps', { count: 'exact' })
    .is('deleted_at', null)

  const term = q?.trim()
  if (term) {
    const digits = onlyDigits(term)
    if (digits.length >= 3 && digits.length === term.replace(/[.\-\s]/g, '').length) query = query.like('cpf', `%${digits}%`)
    else query = query.ilike('search_name', `%${normalizeSearch(term)}%`)
  }

  switch (filter) {
    case 'ativo':
    case 'em_analise':
    case 'bloqueado':
    case 'inativo':
      query = query.eq('status', filter)
      break
    case 'cnh_vencida':
      query = query.lt('cnh_expiry_date', today)
      break
    case 'cnh_vencendo':
      query = query.gte('cnh_expiry_date', today).lte('cnh_expiry_date', addDaysISO(today, alertDays))
      break
  }

  const from = (page - 1) * PAGE_SIZE
  const { data, count, error } = await query.order('full_name').range(from, from + PAGE_SIZE - 1)
  if (error) throw error
  return { drivers: data ?? [], total: count ?? 0, today, alertDays }
}
