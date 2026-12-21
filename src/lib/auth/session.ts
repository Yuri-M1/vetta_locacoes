import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { can, type Permission } from '@/lib/auth/permissions'
import type { Database } from '@/types/database'

export type Profile = Database['public']['Tables']['profiles']['Row']

/** Perfil do usuário autenticado (memoizado por requisição). */
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const userId = data?.claims?.sub
  if (!userId) return null

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  return profile
})

/** Exige usuário autenticado e ativo. */
export async function requireProfile(): Promise<Profile> {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (!profile.active) redirect('/auth/conta-inativa')
  return profile
}

/** Exige uma permissão; caso contrário redireciona para a página de acesso negado. */
export async function requirePermission(permission: Permission): Promise<Profile> {
  const profile = await requireProfile()
  if (!can(profile.role, permission)) redirect('/sem-permissao')
  return profile
}
