// Registra no Vault do Supabase o endereço e o segredo do processador da fila de mensagens.
// O agendador do banco (pg_cron, a cada minuto) usa esses dados para chamar a aplicação
// quando houver mensagens programadas vencidas.
//
// Uso:
//   node --env-file=.env.nuvem scripts/configurar-mensageria.mjs
//
// Requer NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SITE_URL e
// MESSAGING_CRON_SECRET (o mesmo valor publicado como segredo do Worker).
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '')
const secret = process.env.MESSAGING_CRON_SECRET?.trim()

if (!url || !key || !site) {
  console.error('Defina NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e NEXT_PUBLIC_SITE_URL (use --env-file).')
  process.exit(1)
}
if (!secret || secret.length < 32) {
  console.error('Defina MESSAGING_CRON_SECRET com ao menos 32 caracteres (ex.: openssl rand -hex 32).')
  process.exit(1)
}
if (!site.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal)/.test(site)) {
  console.error('NEXT_PUBLIC_SITE_URL precisa usar https://.')
  process.exit(1)
}

const endpoint = `${site}/integracoes/mensagens/processar`
const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
const { error } = await supabase.rpc('messaging_set_dispatcher', { p_url: endpoint, p_secret: secret })
if (error) {
  console.error('Falha ao registrar:', error.message)
  process.exit(1)
}
console.log(`Processador registrado: ${endpoint}`)
