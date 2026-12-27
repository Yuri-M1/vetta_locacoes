// Configura a cobrança automática pelo Asaas:
//   1. registra no Vault do Supabase o endereço e o segredo do gerador de cobranças
//      (o pg_cron chama a aplicação a cada 4 horas quando há locadoras a cobrar);
//   2. com --webhook, cadastra (ou confirma) no Asaas o webhook de cobranças desta aplicação.
//
// Uso:
//   node --env-file=.env.nuvem scripts/configurar-cobranca.mjs [--webhook] [--email avisos@exemplo.com]
//
// Requer NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SITE_URL e
// BILLING_CRON_SECRET (ou MESSAGING_CRON_SECRET) — o mesmo valor publicado como segredo do Worker.
// Com --webhook: ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN (os mesmos do Worker).
import { createClient } from '@supabase/supabase-js'

const args = process.argv.slice(2)
const withWebhook = args.includes('--webhook')
const emailIdx = args.indexOf('--email')
const email = emailIdx >= 0 ? args[emailIdx + 1] : undefined

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '')
const secret = (process.env.BILLING_CRON_SECRET || process.env.MESSAGING_CRON_SECRET || '').trim()

if (!url || !key || !site) {
  console.error('Defina NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e NEXT_PUBLIC_SITE_URL (use --env-file).')
  process.exit(1)
}
if (secret.length < 32) {
  console.error('Defina BILLING_CRON_SECRET (ou MESSAGING_CRON_SECRET) com ao menos 32 caracteres (ex.: openssl rand -hex 32).')
  process.exit(1)
}
if (!site.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal)/.test(site)) {
  console.error('NEXT_PUBLIC_SITE_URL precisa usar https://.')
  process.exit(1)
}

const endpoint = `${site}/integracoes/asaas/cobrancas`
const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
const { error } = await supabase.rpc('platform_billing_set_dispatcher', { p_url: endpoint, p_secret: secret })
if (error) {
  console.error('Falha ao registrar o gerador:', error.message)
  process.exit(1)
}
console.log(`Gerador de cobranças registrado: ${endpoint}`)

if (!withWebhook) process.exit(0)

const apiKey = process.env.ASAAS_API_KEY?.trim()
const token = process.env.ASAAS_WEBHOOK_TOKEN?.trim()
if (!apiKey || !token || token.length < 32) {
  console.error('Para o webhook, defina ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN (32+ caracteres, sem espaços).')
  process.exit(1)
}
const base = apiKey.startsWith('$aact_prod_') || ['producao', 'production'].includes(process.env.ASAAS_ENV ?? '')
  ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3'
const headers = { access_token: apiKey, 'User-Agent': 'Rodatrampo/1.0', 'Content-Type': 'application/json', Accept: 'application/json' }
const webhookUrl = `${site}/integracoes/asaas/webhook`
const events = [
  'PAYMENT_CREATED', 'PAYMENT_UPDATED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE', 'PAYMENT_DELETED',
  'PAYMENT_RESTORED', 'PAYMENT_REFUNDED', 'PAYMENT_PARTIALLY_REFUNDED', 'PAYMENT_RECEIVED_IN_CASH_UNDONE',
  'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE',
]
const body = {
  name: 'Rodatrampo — mensalidades', url: webhookUrl, enabled: true, interrupted: false, apiVersion: 3,
  authToken: token, sendType: 'SEQUENTIALLY', events, ...(email ? { email } : {}),
}

const list = await fetch(`${base}/webhooks`, { headers })
if (!list.ok) {
  console.error(`Asaas recusou a consulta de webhooks (${list.status}). Confira a chave e o ambiente.`)
  process.exit(1)
}
const existing = (await list.json()).data?.find((w) => w.url === webhookUrl)
const res = await fetch(existing ? `${base}/webhooks/${existing.id}` : `${base}/webhooks`, {
  method: existing ? 'PUT' : 'POST', headers, body: JSON.stringify(body),
})
if (!res.ok) {
  const err = await res.json().catch(() => null)
  console.error(`Falha ao ${existing ? 'atualizar' : 'cadastrar'} o webhook (${res.status}):`, err?.errors?.map((e) => e.description).join(' ') ?? '')
  process.exit(1)
}
console.log(`Webhook ${existing ? 'atualizado' : 'cadastrado'} no Asaas (${base.includes('sandbox') ? 'sandbox' : 'produção'}): ${webhookUrl}`)
