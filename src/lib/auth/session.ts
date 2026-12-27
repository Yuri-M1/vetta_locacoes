import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { can, type Permission } from '@/lib/auth/permissions'
import type { Database } from '@/types/database'

export type Profile = Database['public']['Tables']['profiles']['Row']
/** Perfil de quem usa o sistema de uma locadora: sempre com tenant_id. */
export type TenantProfile = Profile & { tenant_id: string }

export type SubscriptionState = 'teste' | 'teste_expirado' | 'em_dia' | 'atrasada' | 'bloqueada' | 'suspensa' | 'isenta'

/** Assinatura da locadora do usuário (public.my_subscription). */
export type Subscription = {
  tenant_id: string
  tenant_name: string
  state: SubscriptionState
  has_access: boolean
  trial_ends_at: string
  paid_until: string | null
  grace_days: number
  blocks_on: string | null
  monthly_price: number
  price_per_vehicle: number
  billable_vehicles: number
  billing_exempt: boolean
  suspended_reason: string | null
  payment_instructions: string | null
  contact_email: string | null
  contact_whatsapp: string | null
  is_admin: boolean
  /** Cobrança automática (Asaas) ativada. */
  auto_billing: boolean
  /** Próximo vencimento: último dia do teste ou dia seguinte ao fim do período pago. */
  next_due_on: string
  /** A cobrança automática é gerada estes dias antes do vencimento. */
  charge_days_before: number
  /** Fatura em aberto (só para o administrador da locadora). */
  open_charge: {
    id: string
    status: 'pendente' | 'vencida'
    amount: number
    vehicles: number
    price_per_vehicle: number
    due_date: string
    invoice_url: string | null
  } | null
}

/** Perfil do usuário autenticado (memoizado por requisição). */
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const userId = data?.claims?.sub
  if (!userId) return null

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  return profile
})

/** Assinatura da locadora (null para quem não pertence a uma locadora). */
export const getSubscription = cache(async (): Promise<Subscription | null> => {
  const supabase = await createClient()
  const { data } = await supabase.rpc('my_subscription')
  return (data as Subscription | null) ?? null
})

/** Administrador do Rodatrampo (painel da plataforma)? */
export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  const supabase = await createClient()
  const { data } = await supabase.rpc('am_platform_admin')
  return data === true
})

/**
 * Exige usuário de uma locadora, ativo e com a assinatura liberada. O banco aplica a mesma
 * regra (RLS); aqui só se escolhe a tela certa: painel da plataforma, conta desativada ou
 * assinatura bloqueada.
 */
export async function requireProfile(): Promise<TenantProfile> {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (await isPlatformAdmin()) redirect('/admin')
  if (!profile.active || !profile.tenant_id) redirect('/auth/conta-inativa')
  const subscription = await getSubscription()
  if (!subscription?.has_access) redirect('/assinatura')
  return profile as TenantProfile
}

/** Exige uma permissão; caso contrário redireciona para a página de acesso negado. */
export async function requirePermission(permission: Permission): Promise<TenantProfile> {
  const profile = await requireProfile()
  if (!can(profile.role, permission)) redirect('/sem-permissao')
  return profile
}

/** Exige o administrador da plataforma. */
export async function requirePlatformAdmin(): Promise<Profile> {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login?next=/admin')
  if (!(await isPlatformAdmin())) redirect('/dashboard')
  return profile
}

/** Usuário de locadora logado, com ou sem acesso liberado (tela de assinatura). */
export async function requireTenantMember(): Promise<{ profile: TenantProfile; subscription: Subscription }> {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (await isPlatformAdmin()) redirect('/admin')
  if (!profile.active || !profile.tenant_id) redirect('/auth/conta-inativa')
  const subscription = await getSubscription()
  if (!subscription) redirect('/auth/conta-inativa')
  return { profile: profile as TenantProfile, subscription }
}
