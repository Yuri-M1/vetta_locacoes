'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { companySettingsSchema } from '@/schemas/company'

export async function updateCompanySettingsAction(input: unknown): Promise<ActionResult> {
  await requirePermission('settings.company')
  const parsed = companySettingsSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { error } = await supabase.from('company_settings').update(parsed.data).eq('id', 1)
  if (error) return dbError(error)

  revalidatePath('/configuracoes', 'layout')
  revalidatePath('/dashboard')
  return { ok: true, message: 'Dados da empresa salvos.' }
}

const LOGO_PATH = /^logo\/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|svg)$/

/** Registra o logotipo já enviado ao bucket `branding` (upload feito pelo navegador, protegido por RLS). */
export async function setCompanyLogoAction(path: string | null): Promise<ActionResult> {
  await requirePermission('settings.company')
  if (path !== null && !LOGO_PATH.test(path)) return { ok: false, error: 'Arquivo de logotipo inválido.' }

  const supabase = await createClient()
  const { data: current } = await supabase.from('company_settings').select('logo_path').eq('id', 1).single()
  const { error } = await supabase.from('company_settings').update({ logo_path: path }).eq('id', 1)
  if (error) return dbError(error)

  if (current?.logo_path && current.logo_path !== path) {
    await supabase.storage.from('branding').remove([current.logo_path])
  }
  revalidatePath('/configuracoes/empresa')
  return { ok: true, message: path ? 'Logotipo atualizado.' : 'Logotipo removido. Os documentos usarão o logotipo padrão da Vetta.' }
}
