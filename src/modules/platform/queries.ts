import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Database } from '@/types/database'
import { requirePlatformAdmin, type SubscriptionState } from '@/lib/auth/session'
import type { Charge } from '@/modules/billing/service'

export type PlatformTenantRow = {
  id: string
  name: string
  owner_email: string | null
  created_at: string
  last_sign_in_at: string | null
  state: SubscriptionState
  trial_ends_at: string
  paid_until: string | null
  /** Mensalidade atual = preço por veículo × veículos (mínimo 1). */
  monthly_price: number
  price_per_vehicle: number
  custom_price: boolean
  billing_exempt: boolean
  users: number
  vehicles: number
  drivers: number
  active_rentals: number
  rentals: number
  overdue_amount: number
  last_payment_on: string | null
}

export type PlatformOverview = {
  today: string
  grace_days: number
  /** Preço por veículo padrão. */
  default_price: number
  tenants: number
  by_state: Partial<Record<SubscriptionState, number>>
  mrr: number
  trial_pipeline: number
  overdue_amount: number
  overdue_tenants: number
  received_month: number
  received_12m: number
  received_series: { month: string; amount: number }[]
  forecast: { month: string; renewals: number; trials: number }[]
  trials_ending: { id: string; name: string; trial_ends_at: string }[]
  due_soon: { id: string; name: string; paid_until: string; price: number }[]
  signups_30d: number
}

export type TenantPayment = {
  id: string
  amount: number
  paid_on: string
  months: number
  period_start: string
  period_end: string
  method: string
  notes: string | null
  created_at: string
  reversed_at: string | null
  reversal_reason: string | null
}

export type PlatformTenantDetail = {
  id: string
  name: string
  owner_email: string | null
  created_at: string
  trial_ends_at: string
  paid_until: string | null
  billing_exempt: boolean
  /** Preço por veículo negociado (nulo = padrão). */
  price_per_vehicle: number | null
  suspended_at: string | null
  suspended_reason: string | null
  notes: string | null
  signup_source: string
  state: SubscriptionState
  /** Mensalidade atual. */
  effective_price: number
  default_price: number
  billable_vehicles: number
  grace_days: number
  /** Cliente no Asaas (cobrança automática ativa). */
  asaas_customer_id: string | null
  next_due_on: string
  charges: Charge[]
  counts: Record<'vehicles' | 'drivers' | 'active_rentals' | 'rentals' | 'contracts' | 'inspections' | 'messages_30d' | 'simulations', number>
  users: { id: string; full_name: string; email: string; role: string; active: boolean; last_sign_in_at: string | null }[]
  payments: TenantPayment[]
}

export type PlatformSettings = {
  price_per_vehicle: number
  trial_days: number
  grace_days: number
  payment_instructions: string | null
  contact_email: string | null
  contact_whatsapp: string | null
  charge_days_before: number
  updated_at: string
}

export async function getPlatformTenants(): Promise<PlatformTenantRow[]> {
  // A página renderiza em paralelo ao layout: o guard precisa estar aqui também.
  await requirePlatformAdmin()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('platform_tenants')
  if (error) throw new Error('Não foi possível carregar as locadoras.')
  return (data ?? []) as PlatformTenantRow[]
}

export async function getPlatformOverview(months = 6): Promise<PlatformOverview> {
  // A página renderiza em paralelo ao layout: o guard precisa estar aqui também.
  await requirePlatformAdmin()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('platform_overview', { p_months: months })
  if (error || !data) throw new Error('Não foi possível carregar a visão geral.')
  return data as PlatformOverview
}

export async function getPlatformTenant(id: string): Promise<PlatformTenantDetail | null> {
  // A página renderiza em paralelo ao layout: o guard precisa estar aqui também.
  await requirePlatformAdmin()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('platform_tenant', { p_tenant: id })
  if (error) throw new Error('Não foi possível carregar a locadora.')
  return (data as PlatformTenantDetail | null) ?? null
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  // A página renderiza em paralelo ao layout: o guard precisa estar aqui também.
  await requirePlatformAdmin()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('platform_settings_get')
  if (error || !data) throw new Error('Não foi possível carregar as configurações.')
  return data as PlatformSettings
}

export type PlatformListingPost = Database['public']['Functions']['platform_listing_posts']['Returns'][number] & {
  image_url: string | null
}

export const LISTING_QUEUES = [
  { value: 'pendente', label: 'Para aprovar' },
  { value: 'publicada', label: 'Publicados' },
  { value: 'recusada', label: 'Recusados e cancelados' },
] as const
export type ListingQueue = (typeof LISTING_QUEUES)[number]['value']

/** Pedidos de publicação no Instagram @rodatrampo, com a arte por URL assinada (service role). */
export async function getPlatformListingPosts(queue: ListingQueue): Promise<PlatformListingPost[]> {
  // A página renderiza em paralelo ao layout: o guard precisa estar aqui também.
  await requirePlatformAdmin()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('platform_listing_posts', { p_status: queue, p_limit: 60 })
  if (error) throw new Error('Não foi possível carregar os anúncios.')
  const rows = data ?? []
  const urls = new Map<string, string>()
  if (rows.length) {
    const { data: signed } = await createAdminClient().storage.from('vehicles').createSignedUrls(rows.map((r) => r.image_path), 1800)
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl)
  }
  return rows.map((r) => ({ ...r, image_url: urls.get(r.image_path) ?? null }))
}

export async function getPlatformListingPendingCount(): Promise<number> {
  await requirePlatformAdmin()
  const supabase = await createClient()
  const { data } = await supabase.rpc('platform_listing_pending_count')
  return data ?? 0
}
