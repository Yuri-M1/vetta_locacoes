'use server'

import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { publicEnv } from '@/lib/env'
import { validationError, type ActionResult } from '@/lib/actions'
import { loginSchema, newPasswordSchema, recoverySchema, safeNextPath } from '@/schemas/auth'

export async function signInAction(input: unknown, next?: string): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error || !data.user) {
    if (error?.code === 'user_banned') return { ok: false, error: 'Este acesso está desativado. Fale com o administrador.' }
    if (error?.status === 429) return { ok: false, error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' }
    return { ok: false, error: 'E-mail ou senha incorretos.' }
  }

  const { data: profile } = await supabase.from('profiles').select('active').eq('id', data.user.id).maybeSingle()
  if (!profile?.active) {
    await supabase.auth.signOut()
    return { ok: false, error: 'Este acesso está desativado. Fale com o administrador.' }
  }

  await supabase.rpc('log_event', { p_action: 'auth.login', p_table_name: 'profiles', p_record_id: data.user.id })
  redirect(safeNextPath(next))
}

export async function requestPasswordResetAction(input: unknown): Promise<ActionResult> {
  const parsed = recoverySchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const origin = (await headers()).get('origin') ?? publicEnv.NEXT_PUBLIC_SITE_URL
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/confirm?next=/redefinir-senha`,
  })
  if (error?.status === 429) {
    return { ok: false, error: 'Muitas solicitações. Aguarde alguns minutos e tente novamente.' }
  }
  // Resposta idêntica exista ou não a conta (não revela quais e-mails estão cadastrados).
  return { ok: true, message: 'Se o e-mail estiver cadastrado, você receberá um link para definir uma nova senha.' }
}

export async function updatePasswordAction(input: unknown): Promise<ActionResult> {
  const parsed = newPasswordSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  if (!claims?.claims?.sub) return { ok: false, error: 'Sessão expirada. Solicite um novo link de redefinição.' }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (error) {
    if (error.code === 'same_password') return { ok: false, error: 'A nova senha deve ser diferente da atual.' }
    if (error.code === 'weak_password') return { ok: false, error: 'Senha fraca. Use letras maiúsculas, minúsculas e números.' }
    return { ok: false, error: 'Não foi possível alterar a senha. Tente novamente.' }
  }
  await supabase.rpc('log_event', { p_action: 'auth.password_changed', p_table_name: 'profiles', p_record_id: claims.claims.sub })
  return { ok: true, message: 'Senha alterada com sucesso.' }
}
