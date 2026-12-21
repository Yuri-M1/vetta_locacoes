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

/** Reaplica o nome do locador nos metadados de todas as contas (poucas: só a equipe interna). */
export async function syncCompanyNameToUsers(name: string | null): Promise<void> {
  const admin = createAdminClient()
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error || !data.users.length) return
    for (const u of data.users) {
      if ((u.user_metadata?.company_name ?? null) === name) continue
      await admin.auth.admin.updateUserById(u.id, { user_metadata: { ...u.user_metadata, company_name: name } })
    }
    if (data.users.length < 200) return
  }
}
