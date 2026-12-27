// Configura o Supabase Auth da nuvem para o domínio de produção e os e-mails do Rodatrampo.
//
// Muda SÓ o que o fluxo de e-mail precisa (nada mais do Auth é tocado):
//   - Site URL (base dos links dos e-mails) e Redirect URLs permitidas;
//   - assunto e HTML dos e-mails de redefinição de senha e de convite (supabase/templates);
//   - com RESEND_API_KEY: SMTP próprio pelo Resend (smtp.resend.com), exigido pelo Supabase para
//     usar modelos próprios. Remetente: EMAIL_FROM (padrão "Rodatrampo <nao-responda@rodatrampo.com>"),
//     num domínio verificado no Resend.
// Sem estes ajustes, o Supabase manda o link para a Site URL antiga (ex.: http://localhost:3000).
//
// Requer um token pessoal do Supabase (https://supabase.com/dashboard/account/tokens) em
// SUPABASE_ACCESS_TOKEN — guarde só no .env.nuvem (fora do git) e apague o token depois de usar.
//
// Uso:
//   node --env-file=.env.nuvem scripts/configurar-auth-nuvem.mjs            # só mostra o que mudaria
//   node --env-file=.env.nuvem scripts/configurar-auth-nuvem.mjs --aplicar  # aplica
// Opcional: --site=https://rodatrampo.com (padrão: NEXT_PUBLIC_SITE_URL do .env.nuvem).
import fs from 'node:fs/promises'
import path from 'node:path'

const args = process.argv.slice(2)
const apply = args.includes('--aplicar')
const siteArg = args.find((a) => a.startsWith('--site='))?.slice('--site='.length)

const token = process.env.SUPABASE_ACCESS_TOKEN
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const site = (siteArg || process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/+$/, '')
const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(supabaseUrl)?.[1]

function fail(message) {
  console.error(`Erro: ${message}`)
  process.exitCode = 1
}

if (!token) fail('defina SUPABASE_ACCESS_TOKEN (token pessoal do Supabase) no .env.nuvem.')
else if (!ref) fail('NEXT_PUBLIC_SUPABASE_URL não é a URL de um projeto do Supabase na nuvem.')
else if (!/^https:\/\/[a-z0-9.-]+$/i.test(site) || /localhost|127\.0\.0\.1/.test(site)) fail(`Site URL inválida para produção: "${site}". Use --site=https://rodatrampo.com.`)
else await main()

async function main() {
  const api = `https://api.supabase.com/v1/projects/${ref}/config/auth`
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  const res = await fetch(api, { headers })
  if (!res.ok) return fail(`não foi possível ler a configuração do Auth (HTTP ${res.status}). Confira o token e o acesso ao projeto.`)
  const current = await res.json()

  // Redirect URLs: mantém as existentes e acrescenta o domínio (com e sem www) e o endereço atual.
  const host = new URL(site).host.replace(/^www\./, '')
  const wanted = [`https://${host}/**`, `https://www.${host}/**`]
  const existing = String(current.uri_allow_list ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const allowList = [...new Set([...existing, ...wanted])]

  const config = await fs.readFile(path.resolve('supabase/config.jsonc'), 'utf8')
  const subject = (kind) => new RegExp(`"${kind}":\\s*\\{\\s*"subject":\\s*"([^"]+)"`).exec(config)?.[1]
  const template = (kind) => fs.readFile(path.resolve(`supabase/templates/${kind}.html`), 'utf8')

  const urls = { site_url: site, uri_allow_list: allowList.join(',') }
  const emails = {
    mailer_subjects_recovery: subject('recovery'),
    mailer_templates_recovery_content: await template('recovery'),
    mailer_subjects_invite: subject('invite'),
    mailer_templates_invite_content: await template('invite'),
  }
  if (Object.values(emails).some((v) => !v)) return fail('assuntos ou modelos não encontrados em supabase/config.jsonc e supabase/templates.')

  const resendKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.EMAIL_FROM?.trim() || 'Rodatrampo <nao-responda@rodatrampo.com>'
  const fromMatch = /^(.*?)\s*<([^>]+)>$/.exec(from)
  const smtp = resendKey?.startsWith('re_') ? {
    smtp_host: 'smtp.resend.com', smtp_port: '465', smtp_user: 'resend', smtp_pass: resendKey,
    smtp_admin_email: fromMatch ? fromMatch[2] : from, smtp_sender_name: fromMatch ? fromMatch[1] : 'Rodatrampo',
  } : null

  const changed = (patch) => Object.fromEntries(Object.entries(patch).filter(([k, v]) => current[k] !== v))
  const urlChanges = changed(urls)
  const emailChanges = changed(emails)

  console.log(`Projeto ${ref}`)
  console.log(`Site URL:       ${current.site_url ?? '—'}  →  ${site}${urlChanges.site_url ? '' : '  (sem mudança)'}`)
  console.log(`Redirect URLs:  ${existing.join(', ') || '—'}`)
  console.log(`            →   ${allowList.join(', ')}${urlChanges.uri_allow_list ? '' : '  (sem mudança)'}`)
  for (const kind of ['recovery', 'invite']) {
    const label = kind === 'recovery' ? 'Redefinição de senha' : 'Convite'
    const differs = `mailer_templates_${kind}_content` in emailChanges || `mailer_subjects_${kind}` in emailChanges
    console.log(`E-mail ${label}: ${differs ? `será atualizado ("${emails[`mailer_subjects_${kind}`]}")` : 'sem mudança'}`)
  }
  console.log(`SMTP próprio:   ${current.smtp_host ? `configurado (${current.smtp_host})` : 'não configurado (servidor padrão do Supabase)'}`
    + (smtp ? `  →  Resend (${smtp.smtp_sender_name} <${smtp.smtp_admin_email}>)` : '  (defina RESEND_API_KEY para usar o Resend)'))

  if (!apply) {
    console.log('\nNada foi alterado. Rode com --aplicar para gravar.')
    return
  }

  if (Object.keys(urlChanges).length) {
    const r = await fetch(api, { method: 'PATCH', headers, body: JSON.stringify(urlChanges) })
    if (!r.ok) return fail(`a Site URL / Redirect URLs não foram gravadas (HTTP ${r.status}): ${(await r.text()).slice(0, 300)}`)
    console.log('\n✓ Site URL e Redirect URLs gravadas.')
  }
  if (smtp) {
    const r = await fetch(api, { method: 'PATCH', headers, body: JSON.stringify(smtp) })
    if (!r.ok) return fail(`o SMTP do Resend não foi gravado (HTTP ${r.status}): ${(await r.text()).slice(0, 300)}`)
    console.log('✓ SMTP do Resend gravado (e-mails do login saem pelo Resend).')
  }
  if (Object.keys(emailChanges).length) {
    const r = await fetch(api, { method: 'PATCH', headers, body: JSON.stringify(emailChanges) })
    if (!r.ok) {
      return fail(`os modelos de e-mail não foram gravados (HTTP ${r.status}): ${(await r.text()).slice(0, 300)}\n`
        + 'Em projetos novos do plano Free, o Supabase só permite editar os modelos com SMTP próprio '
        + '(Authentication > Emails > SMTP Settings). Configure o SMTP e rode de novo.')
    }
    console.log('✓ E-mails de redefinição de senha e de convite gravados.')
  }
  console.log('Pronto. Peça um novo link em /recuperar-senha (os links enviados antes continuam com o endereço antigo).')
}
