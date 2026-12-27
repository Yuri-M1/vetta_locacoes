// Registra no Vault do Supabase o endereço e o segredo do processador de e-mails automáticos
// (o pg_cron chama a aplicação a cada hora quando há e-mails pendentes).
//
// Uso:
//   node --env-file=.env.nuvem scripts/configurar-emails.mjs [--site=https://rodatrampo.com]
//
// Requer NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e um segredo de 32+ caracteres em
// EMAIL_CRON_SECRET (ou BILLING_CRON_SECRET / MESSAGING_CRON_SECRET) — o mesmo do Worker.
import { createClient } from '@supabase/supabase-js'

const siteArg = process.argv.slice(2).find((a) => a.startsWith('--site='))?.slice('--site='.length)
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const site = (siteArg || process.env.EMAIL_SITE_URL || 'https://rodatrampo.com').replace(/\/+$/, '')
const secret = (process.env.EMAIL_CRON_SECRET || process.env.BILLING_CRON_SECRET || process.env.MESSAGING_CRON_SECRET || '').trim()

if (!url || !key) {
  console.error('Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (use --env-file).')
  process.exitCode = 1
} else if (secret.length < 32) {
  console.error('Defina EMAIL_CRON_SECRET (ou BILLING_CRON_SECRET / MESSAGING_CRON_SECRET) com ao menos 32 caracteres.')
  process.exitCode = 1
} else if (!site.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal)/.test(site)) {
  console.error('O endereço do site precisa usar https://.')
  process.exitCode = 1
} else {
  const endpoint = `${site}/integracoes/emails/processar`
  const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error } = await supabase.rpc('platform_email_set_dispatcher', { p_url: endpoint, p_secret: secret })
  if (error) {
    console.error('Falha ao registrar:', error.message)
    process.exitCode = 1
  } else {
    console.log(`Processador de e-mails registrado: ${endpoint}`)
  }
}
