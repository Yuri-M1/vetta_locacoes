'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requirePermission, requireProfile } from '@/lib/auth/session'
import { publicEnv } from '@/lib/env'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { appRoleSchema, createUserSchema, updateOwnProfileSchema } from '@/schemas/users'
import { companyDisplayName } from '@/modules/users/brand'

const uuid = z.uuid()

export async function createUserAction(input: unknown): Promise<ActionResult> {
  const me = await requirePermission('settings.users')
  // O novo usuário pertence sempre à locadora de quem o cria.
  const tenantId = me.tenant_id
  if (!tenantId) return { ok: false, error: 'Sua conta não pertence a uma locadora.' }
  const parsed = createUserSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const data = parsed.data

  const admin = createAdminClient()
  let userId: string | undefined
  // Nome do locador para os modelos de e-mail do Auth ({{ .Data.company_name }}).
  const companyName = await companyDisplayName(await createClient())

  if (data.mode === 'password') {
    const { data: created, error } = await admin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.full_name, company_name: companyName, tenant_id: tenantId },
      app_metadata: { role: data.role, tenant_id: tenantId },
    })
    if (error) return authAdminError(error)
    userId = created.user?.id
  } else {
    const origin = (await headers()).get('origin') ?? publicEnv.NEXT_PUBLIC_SITE_URL
    const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(data.email, {
      data: { full_name: data.full_name, company_name: companyName, tenant_id: tenantId },
      redirectTo: `${origin}/auth/confirm?next=/redefinir-senha`,
    })
    if (error) return authAdminError(error)
    userId = invited.user?.id
    // O convite não aceita app_metadata: papel, locadora e ativação são aplicados no perfil
    // (contas sem papel definido pelo servidor nascem inativas e sem locadora).
    if (userId) {
      const { error: roleError } = await admin.from('profiles').update({ role: data.role, active: true, tenant_id: tenantId }).eq('id', userId)
      if (roleError) return dbError(roleError, 'Usuário convidado, mas não foi possível definir o papel.')
    }
  }

  const supabase = await createClient()
  await supabase.rpc('log_event', {
    p_action: 'users.created',
    p_table_name: 'profiles',
    p_record_id: userId,
    p_context: { email: data.email, role: data.role, mode: data.mode },
  })

  revalidatePath('/configuracoes/usuarios')
  return {
    ok: true,
    message: data.mode === 'invite' ? `Convite enviado para ${data.email}.` : 'Usuário criado. Informe a senha provisória ao usuário.',
  }
}

export async function updateUserRoleAction(userId: string, role: string): Promise<ActionResult> {
  const me = await requirePermission('settings.users')
  const id = uuid.safeParse(userId)
  const parsedRole = appRoleSchema.safeParse(role)
  if (!id.success || !parsedRole.success) return { ok: false, error: 'Dados inválidos.' }
  if (id.data === me.id) return { ok: false, error: 'Você não pode alterar o seu próprio papel.' }

  const supabase = await createClient()
  const { error } = await supabase.from('profiles').update({ role: parsedRole.data }).eq('id', id.data)
  if (error) return dbError(error)

  revalidatePath('/configuracoes/usuarios')
  return { ok: true, message: 'Papel atualizado.' }
}

export async function setUserActiveAction(userId: string, active: boolean): Promise<ActionResult> {
  const me = await requirePermission('settings.users')
  const id = uuid.safeParse(userId)
  if (!id.success) return { ok: false, error: 'Usuário inválido.' }
  if (id.data === me.id) return { ok: false, error: 'Você não pode desativar o seu próprio acesso.' }

  const supabase = await createClient()
  // A RLS só deixa alterar usuários da própria locadora; sem linha alterada, nada de mexer no Auth.
  const { data: changed, error } = await supabase.from('profiles').update({ active }).eq('id', id.data).select('id')
  if (error) return dbError(error)
  if (!changed?.length) return { ok: false, error: 'Usuário não encontrado.' }

  // Bloqueia (ou libera) o login no Auth, encerrando o acesso também na renovação do token.
  const admin = createAdminClient()
  const { error: banError } = await admin.auth.admin.updateUserById(id.data, { ban_duration: active ? 'none' : '876000h' })
  if (banError) {
    console.error('[users] ban', banError)
    return { ok: false, error: 'Situação atualizada, mas não foi possível bloquear o login. Tente novamente.' }
  }

  revalidatePath('/configuracoes/usuarios')
  return { ok: true, message: active ? 'Acesso reativado.' : 'Acesso desativado.' }
}

export async function updateOwnProfileAction(input: unknown): Promise<ActionResult> {
  const me = await requireProfile()
  const parsed = updateOwnProfileSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { error } = await supabase.from('profiles').update(parsed.data).eq('id', me.id)
  if (error) return dbError(error)

  revalidatePath('/', 'layout')
  return { ok: true, message: 'Perfil atualizado.' }
}

function authAdminError(error: { code?: string; status?: number; message: string }): ActionResult<never> {
  if (error.code === 'email_exists' || error.code === 'user_already_exists' || /already/i.test(error.message)) {
    return { ok: false, error: 'Já existe um usuário com este e-mail.', fieldErrors: { email: ['E-mail já cadastrado.'] } }
  }
  if (error.code === 'weak_password') {
    return { ok: false, error: 'Senha fraca.', fieldErrors: { password: ['Use letras maiúsculas, minúsculas e números.'] } }
  }
  if (error.status === 429) return { ok: false, error: 'Limite de envio de e-mails atingido. Tente mais tarde.' }
  console.error('[auth.admin]', error)
  return { ok: false, error: 'Não foi possível criar o usuário.' }
}
