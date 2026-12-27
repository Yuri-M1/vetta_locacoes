import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Database } from '@/types/database'

/**
 * Nome do locador exibido nos e-mails do Supabase Auth. Os modelos de e-mail só enxergam
 * os metadados do usuário ({{ .Data.company_name }}), então o nome é gravado em cada conta
 * na criação e reaplicado quando a empresa muda de nome.
 */
export async function companyDisplayName(supabase: SupabaseClient<Database>): Promise<string | null> {
  const { data } = await supabase.from('company_settings').select('trade_name, legal_name').eq('id', 1).maybeSingle()
  return data?.trade_name?.trim() || data?.legal_name?.trim() || null
}

/**
 * Reaplica o nome do locador nos metadados das contas da PRÓPRIA locadora. A lista de
 * usuários vem da sessão (RLS por locadora); a service role só grava nesses ids.
 */
export async function syncCompanyNameToUsers(supabase: SupabaseClient<Database>, name: string | null): Promise<void> {
  const { data: team } = await supabase.from('profiles').select('id')
  const admin = createAdminClient()
  for (const { id } of team ?? []) {
    const { data } = await admin.auth.admin.getUserById(id)
    const u = data?.user
    if (!u || (u.user_metadata?.company_name ?? null) === name) continue
    await admin.auth.admin.updateUserById(u.id, { user_metadata: { ...u.user_metadata, company_name: name } })
  }
}
