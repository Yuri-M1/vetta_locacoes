'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { validationError, type ActionResult } from '@/lib/actions'
import { signupSchema } from '@/schemas/signup'
import { sendPendingEmailsSoon } from '@/modules/emails/service'
import { processTrialManuals } from './trial-manual'

/** Hash do IP (com sal opcional): limita cadastros por conexão sem guardar o endereço. */
async function ipHash(): Promise<string> {
  const h = await headers()
  const ip = h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip') ?? 'desconhecido'
  const data = new TextEncoder().encode(`${process.env.SIGNUP_IP_SALT ?? 'rodatrampo'}:${ip}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Cria a locadora (banco: tenant_signup, com os dados iniciais e 7 dias de teste), o usuário
 * administrador dela no Auth e já entra no sistema. A service role é usada só aqui, depois da
 * validação, porque o cadastro público do Auth fica desligado.
 */
export async function signUpAction(input: unknown): Promise<ActionResult> {
  const parsed = signupSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const data = parsed.data
  if (data.website) return { ok: false, error: 'Não foi possível concluir o cadastro.' }

  const admin = createAdminClient()
  const { data: tenantId, error } = await admin.rpc('tenant_signup', {
    p_name: data.company_name,
    p_email: data.email,
    p_ip_hash: await ipHash(),
  })
  if (error || !tenantId) {
    if (error?.code === 'RT409') {
      return { ok: false, error: 'Este e-mail já tem cadastro. Entre ou recupere a senha.', fieldErrors: { email: ['E-mail já cadastrado.'] } }
    }
    if (error?.code === 'RT429') return { ok: false, error: 'Muitos cadastros a partir desta conexão. Tente novamente mais tarde.' }
    if (error?.code === '22023') return { ok: false, error: error.message }
    console.error('[cadastro] tenant_signup', error)
    return { ok: false, error: 'Não foi possível concluir o cadastro. Tente novamente.' }
  }

  const { error: createError } = await admin.auth.admin.createUser({
    email: data.email,
    password: data.password,
    email_confirm: true,
    user_metadata: { full_name: data.full_name, company_name: data.company_name, tenant_id: tenantId },
    app_metadata: { role: 'admin', tenant_id: tenantId },
  })
  if (createError) {
    await admin.rpc('tenant_signup_abort', { p_tenant: tenantId })
    if (createError.code === 'email_exists' || createError.code === 'user_already_exists') {
      return { ok: false, error: 'Este e-mail já tem cadastro. Entre ou recupere a senha.', fieldErrors: { email: ['E-mail já cadastrado.'] } }
    }
    if (createError.code === 'weak_password') {
      return { ok: false, error: 'Senha fraca. Use letras maiúsculas, minúsculas e números.', fieldErrors: { password: ['Senha fraca.'] } }
    }
    console.error('[cadastro] createUser', createError)
    return { ok: false, error: 'Não foi possível concluir o cadastro. Tente novamente.' }
  }

  // O teste já está ativo. A entrega é tentada agora, sem impedir o acesso se o provedor falhar.
  try {
    await processTrialManuals(tenantId)
  } catch {
    console.error('[cadastro] não foi possível concluir a entrega do manual')
  }

  const supabase = await createClient()
  const { error: signInError } = await supabase.auth.signInWithPassword({ email: data.email, password: data.password })
  if (signInError) redirect('/login')
  await supabase.rpc('log_event', { p_action: 'tenants.signup', p_table_name: 'tenants', p_record_id: tenantId })
  sendPendingEmailsSoon() // boas-vindas
  redirect('/dashboard?boas-vindas=1')
}
