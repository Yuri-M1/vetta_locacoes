import 'server-only'
import { createClient as createAnonClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { publicEnv } from '@/lib/env'
import type { Database } from '@/types/database'
import type { DriverLeadRow } from './format'

export type LeadStatus = Database['public']['Enums']['driver_lead_status']
export const LEAD_FILTERS = [
  { value: 'em_analise', label: 'Em análise' },
  { value: 'aprovado', label: 'Aprovados' },
  { value: 'reprovado', label: 'Reprovados' },
] as const

/** Dados públicos do anúncio para o formulário (nenhum dado pessoal). */
export type SignupInfo = {
  accepting: boolean
  brand: string
  model: string
  version: string | null
  manufacture_year: number
  model_year: number
  fuel: string
  weekly_price: number
  deposit_amount: number
  deposit_installments: number
  deposit_installment_amount: number
  maintenance_by: Database['public']['Enums']['cost_responsibility']
  insurance_by: Database['public']['Enums']['cost_responsibility']
  company_name: string
  company_whatsapp: string | null
  logo_url: string | null
}

export async function getSignupInfo(code: string): Promise<SignupInfo | null> {
  const { data, error } = await createAdminClient().rpc('driver_signup_info', { p_code: code })
  if (error || !data) return null
  const info = data as unknown as Omit<SignupInfo, 'logo_url'> & { logo_path: string | null }
  // Logo da locadora: bucket público "branding" (mesma URL do anúncio).
  const anon = createAnonClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const logo_url = info.logo_path ? anon.storage.from('branding').getPublicUrl(info.logo_path).data.publicUrl : null
  return { ...info, logo_url }
}

export type LeadListItem = Pick<DriverLeadRow, 'id' | 'full_name' | 'vehicle_label' | 'status' | 'submitted_at' | 'whatsapp' | 'decided_at'>

export async function listDriverLeads({ status }: { status?: string | null }) {
  const supabase = await createClient()
  let query = supabase
    .from('driver_leads')
    .select('id, full_name, vehicle_label, status, submitted_at, whatsapp, decided_at')
    .order('submitted_at', { ascending: false })
    .limit(200)
  if (status && LEAD_FILTERS.some((f) => f.value === status)) query = query.eq('status', status as LeadStatus)
  const { data } = await query
  return (data ?? []) as LeadListItem[]
}

export async function countPendingLeads(): Promise<number> {
  const supabase = await createClient()
  const { count } = await supabase.from('driver_leads').select('id', { count: 'exact', head: true }).eq('status', 'em_analise')
  return count ?? 0
}

export type LeadFile = { id: string; kind: string; mime_type: string; url: string | null }

export async function getDriverLead(id: string) {
  const supabase = await createClient()
  const { data: lead } = await supabase.from('driver_leads').select('*').eq('id', id).maybeSingle()
  if (!lead) return null
  const [{ data: files }, decider, driver] = await Promise.all([
    supabase.from('driver_lead_files').select('id, kind, storage_path, mime_type').eq('lead_id', id).order('created_at'),
    lead.decided_by ? supabase.from('profiles').select('full_name').eq('id', lead.decided_by).maybeSingle() : Promise.resolve({ data: null }),
    lead.driver_id ? supabase.from('drivers').select('id, full_name').eq('id', lead.driver_id).maybeSingle() : Promise.resolve({ data: null }),
  ])
  // URLs assinadas curtas (10 min) para ver os documentos; a política do bucket só libera ao administrador.
  const paths = (files ?? []).map((f) => f.storage_path)
  const { data: signed } = paths.length
    ? await supabase.storage.from('driver-leads').createSignedUrls(paths, 600)
    : { data: [] as { path: string | null; signedUrl: string }[] }
  const urlOf = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]))
  const leadFiles: LeadFile[] = (files ?? []).map((f) => ({ id: f.id, kind: f.kind, mime_type: f.mime_type, url: urlOf.get(f.storage_path) ?? null }))
  return {
    lead: lead as DriverLeadRow,
    files: leadFiles,
    decidedBy: (decider.data as { full_name: string } | null)?.full_name ?? null,
    driver: driver.data as { id: string; full_name: string } | null,
  }
}
