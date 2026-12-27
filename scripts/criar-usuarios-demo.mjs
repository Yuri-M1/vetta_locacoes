// Cria usuários de DEMONSTRAÇÃO (um por papel) no Supabase LOCAL.
// Recusa-se a rodar contra qualquer URL que não seja localhost.
//
// Uso: pnpm db:usuarios-demo
import { createClient } from '@supabase/supabase-js'

export const DEMO_PASSWORD = 'Vetta@Demo2026'
/** Locadora legada (Vetta Locações) da arquitetura multi-tenant: os dados de demonstração ficam nela. */
export const DEMO_TENANT = '00000000-0000-4000-a000-000000000001'
export const DEMO_USERS = [
  { email: 'admin@vetta.demo', full_name: 'Ana Administradora (DEMO)', role: 'admin' },
  { email: 'gerente@vetta.demo', full_name: 'Gustavo Gerente (DEMO)', role: 'gerente' },
  { email: 'operador@vetta.demo', full_name: 'Olívia Operadora (DEMO)', role: 'operador' },
  // Administração do Rodatrampo (painel da plataforma): não pertence a nenhuma locadora.
  { email: 'plataforma@vetta.demo', full_name: 'Paula Plataforma (DEMO)', role: null, platform: true },
]

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url) || !key) {
  console.error('Somente para o Supabase local (NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321).')
  process.exit(1)
}

const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
const { data: existing, error: listError } = await supabase.auth.admin.listUsers({ perPage: 1000 })
if (listError) throw listError

for (const user of DEMO_USERS) {
  const found = existing.users.find((u) => u.email === user.email)
  if (found) {
    await supabase.auth.admin.updateUserById(found.id, { password: DEMO_PASSWORD, ban_duration: 'none' })
    await supabase.from('profiles').update(user.platform ? { active: true, full_name: user.full_name } : { role: user.role, active: true, full_name: user.full_name }).eq('id', found.id)
    console.log(`atualizado: ${user.email} (${user.role ?? 'plataforma'})`)
    continue
  }
  const { error } = await supabase.auth.admin.createUser({
    email: user.email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: user.full_name },
    app_metadata: user.platform ? { platform_admin: true } : { role: user.role, tenant_id: DEMO_TENANT },
  })
  if (error) throw error
  console.log(`criado: ${user.email} (${user.role ?? 'plataforma'})`)
}
console.log(`Senha de todos os usuários de demonstração: ${DEMO_PASSWORD}`)
