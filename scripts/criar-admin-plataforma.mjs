// Cria (ou promove) um administrador do Rodatrampo: acesso ao painel da plataforma em /admin.
// Ele não pertence a nenhuma locadora e não vê os dados delas, só contagens e assinaturas.
//
// Uso:
//   node --env-file=.env.nuvem scripts/criar-admin-plataforma.mjs --email <e-mail do administrador> --nome "Administração Rodatrampo"
//
// Conta nova: gera uma senha provisória forte, exibida UMA vez no terminal (troque no primeiro acesso
// ou use "Esqueci minha senha"). Conta existente: apenas recebe o acesso à plataforma.
import { randomBytes } from 'node:crypto'
import { parseArgs } from 'node:util'
import { createClient } from '@supabase/supabase-js'

const { values } = parseArgs({ options: { email: { type: 'string' }, nome: { type: 'string' } } })
const email = values.email?.trim().toLowerCase()
if (!email || !values.nome) {
  console.error('Informe --email e --nome.')
  process.exit(1)
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (use --env-file).')
  process.exit(1)
}

const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
let found = null
for (let page = 1; page <= 50 && !found; page++) {
  const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 })
  if (error) throw error
  found = data.users.find((u) => u.email === email) ?? null
  if (data.users.length < 200) break
}

if (found) {
  const { error } = await supabase.auth.admin.updateUserById(found.id, {
    app_metadata: { ...found.app_metadata, platform_admin: true },
  })
  if (error) throw error
  console.log(`Acesso à plataforma concedido a ${email}.`)
} else {
  const password = `Rt${randomBytes(12).toString('base64url')}7a`
  const { error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: values.nome.trim() },
    app_metadata: { platform_admin: true },
  })
  if (error) throw error
  console.log(`Administrador da plataforma criado: ${email}`)
  console.log(`Senha provisória: ${password}`)
  console.log('Troque a senha no primeiro acesso (Esqueci minha senha, ou Meu perfil).')
}
