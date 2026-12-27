// Cria o primeiro administrador do sistema (cadastro público é desabilitado).
//
// Uso:
//   node --env-file=.env.local scripts/criar-admin.mjs --email admin@empresa.com.br --nome "Nome Completo" [--locadora <uuid>]
//
// Sem --locadora, o administrador entra na locadora legada (Vetta Locações). Novas locadoras
// normalmente se cadastram sozinhas em /cadastro.
//
// Gera uma senha provisória forte, exibida UMA vez no terminal. Troque-a no
// primeiro acesso em "Meu perfil".
import { randomBytes } from 'node:crypto'
import { parseArgs } from 'node:util'
import { createClient } from '@supabase/supabase-js'

const { values } = parseArgs({ options: { email: { type: 'string' }, nome: { type: 'string' }, locadora: { type: 'string' } } })
const tenantId = values.locadora ?? '00000000-0000-4000-a000-000000000001'
if (!/^[0-9a-f-]{36}$/i.test(tenantId)) {
  console.error('--locadora deve ser o id (uuid) da locadora.')
  process.exit(1)
}
if (!values.email || !values.nome) {
  console.error('Informe --email e --nome.')
  process.exit(1)
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (use --env-file).')
  process.exit(1)
}

// Garante maiúscula, minúscula e dígito (política do Auth).
const password = `Vt${randomBytes(12).toString('base64url')}9a`
const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
const { data, error } = await supabase.auth.admin.createUser({
  email: values.email.trim().toLowerCase(),
  password,
  email_confirm: true,
  user_metadata: { full_name: values.nome.trim() },
  app_metadata: { role: 'admin', tenant_id: tenantId },
})
if (error) {
  console.error('Erro ao criar administrador:', error.message)
  process.exit(1)
}
console.log(`Administrador criado: ${data.user.email}`)
console.log(`Senha provisória: ${password}`)
console.log('Altere a senha no primeiro acesso (Meu perfil > Alterar senha).')
