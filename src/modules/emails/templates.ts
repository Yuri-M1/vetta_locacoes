import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'

/**
 * Modelos dos e-mails automáticos às locadoras, no visual do app (asfalto #0E1217, painel #161B22,
 * sinal #F5B82E) — o mesmo dos e-mails de convite e senha (supabase/templates). HTML em tabelas
 * com estilos inline (compatível com Gmail/Outlook) e versão em texto puro.
 */

export type EmailKind = 'boas_vindas' | 'teste_3_dias' | 'teste_ultimo_dia' | 'teste_encerrado' | 'pagamento_recebido' | 'acesso_bloqueado'

export type EmailData = {
  tenant_name: string
  monthly_price?: number
  vehicles?: number
  price_per_vehicle?: number
  grace_days?: number
  contact_email?: string | null
  trial_ends_at?: string
  trial_days?: number
  days_left?: number
  auto_billing?: boolean
  paid_until?: string
  amount?: number
  paid_on?: string
  period_start?: string
  period_end?: string
  method?: string
  months?: number
}

export type RenderedEmail = { subject: string; html: string; text: string }

const METHODS: Record<string, string> = { pix: 'Pix', boleto: 'Boleto', cartao: 'Cartão', transferencia: 'Transferência', dinheiro: 'Dinheiro', outro: 'Outro' }

export function emailSiteUrl(): string {
  return (process.env.EMAIL_SITE_URL?.trim() || 'https://rodatrampo.com').replace(/\/+$/, '')
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export type Block =
  | { type: 'p'; text: string }
  | { type: 'muted'; text: string }
  | { type: 'facts'; rows: [label: string, value: string][] }
  | { type: 'steps'; items: string[] }

export type Layout = {
  preheader: string
  eyebrow: string
  title: string
  blocks: Block[]
  /** Botão principal (e-mails ao motorista interessado podem não ter). */
  cta?: { label: string; href: string }
  tenantName: string
  /** Substitui a linha "Mensagem automática … para os administradores de X" (e-mails a quem não é da locadora). */
  footer?: string
  tone?: 'signal' | 'warning' | 'positive'
}

const TONES = { signal: '#F5B82E', warning: '#F08C4B', positive: '#4CC38A' }

function renderBlock(b: Block): string {
  switch (b.type) {
    case 'p':
      return `<tr><td style="padding:12px 28px 0;font-size:15px;line-height:23px;color:#C9D1DB">${escapeHtml(b.text)}</td></tr>`
    case 'muted':
      return `<tr><td style="padding:12px 28px 0;font-size:13px;line-height:20px;color:#939EAC">${escapeHtml(b.text)}</td></tr>`
    case 'facts':
      return `<tr><td style="padding:18px 28px 0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#1E252E" style="background:#1E252E;border-radius:12px">
          ${b.rows.map(([label, value], i) => `<tr>
            <td style="padding:${i === 0 ? '14px' : '8px'} 16px ${i === b.rows.length - 1 ? '14px' : '0'};font-size:13px;line-height:18px;color:#939EAC;white-space:nowrap">${escapeHtml(label)}</td>
            <td align="right" style="padding:${i === 0 ? '14px' : '8px'} 16px ${i === b.rows.length - 1 ? '14px' : '0'};font-size:14px;line-height:18px;font-weight:bold;color:#F3F5F7;font-family:'Courier New',Courier,monospace">${escapeHtml(value)}</td>
          </tr>`).join('')}
        </table>
      </td></tr>`
    case 'steps':
      return `<tr><td style="padding:16px 28px 0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          ${b.items.map((item, i) => `<tr>
            <td valign="top" width="30" style="padding:0 0 10px"><div style="width:22px;height:22px;border-radius:11px;background:#F5B82E;color:#0E1217;font-size:12px;line-height:22px;font-weight:bold;text-align:center">${i + 1}</div></td>
            <td valign="top" style="padding:1px 0 10px;font-size:14px;line-height:21px;color:#C9D1DB">${escapeHtml(item)}</td>
          </tr>`).join('')}
        </table>
      </td></tr>`
  }
}

function blockText(b: Block): string {
  switch (b.type) {
    case 'p':
    case 'muted':
      return b.text
    case 'facts':
      return b.rows.map(([l, v]) => `${l}: ${v}`).join('\n')
    case 'steps':
      return b.items.map((s, i) => `${i + 1}. ${s}`).join('\n')
  }
}

export function renderLayout(l: Layout): { html: string; text: string } {
  const site = emailSiteUrl()
  const tone = TONES[l.tone ?? 'signal']
  const footer = l.footer ?? `Mensagem automática do Rodatrampo para os administradores de ${l.tenantName}.`
  const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="dark">
    <meta name="supported-color-schemes" content="dark">
    <title>${escapeHtml(l.title)} · Rodatrampo</title>
  </head>
  <body style="margin:0;padding:0;background:#0E1217;font-family:Arial,Helvetica,sans-serif;color:#F3F5F7" bgcolor="#0E1217">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#0E1217">${escapeHtml(l.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0E1217" style="background:#0E1217;padding:32px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
          <tr><td align="center" style="padding:0 0 8px">
            <img src="${site}/brand/rodatrampo-logo-email.png" alt="Rodatrampo" width="220" height="35"
                 style="display:block;width:220px;height:35px;border:0;outline:none;text-decoration:none">
          </td></tr>
          <tr><td align="center" style="padding:0 0 24px;font-size:14px;line-height:20px;font-weight:bold;color:#F5B82E">Toda roda no controle.</td></tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#161B22" style="max-width:520px;background:#161B22;border:1px solid #2A333E;border-radius:16px;border-top:4px solid ${tone}">
          <tr><td style="padding:26px 28px 0;font-size:11px;line-height:16px;letter-spacing:3px;text-transform:uppercase;font-family:'Courier New',Courier,monospace;color:${tone}">${escapeHtml(l.eyebrow)}</td></tr>
          <tr><td style="padding:8px 28px 0;font-size:24px;line-height:31px;font-weight:bold;color:#F3F5F7">${escapeHtml(l.title)}</td></tr>
          ${l.blocks.map(renderBlock).join('\n          ')}
          ${l.cta ? `<tr><td style="padding:24px 28px 8px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
              <td align="center" bgcolor="#F5B82E" style="background:#F5B82E;border-radius:10px">
                <a href="${escapeHtml(l.cta.href)}" style="display:block;padding:15px 24px;font-size:16px;line-height:20px;font-weight:bold;color:#0E1217;text-decoration:none;border-radius:10px">${escapeHtml(l.cta.label)}</a>
              </td>
            </tr></table>
          </td></tr>
          <tr><td style="padding:12px 28px 26px;font-size:12px;line-height:18px;color:#6B7684;text-align:center">
            Ou acesse <a href="${site}" style="color:#F5B82E;text-decoration:underline">${escapeHtml(site.replace(/^https?:\/\//, ''))}</a>
          </td></tr>` : '<tr><td style="padding:0 0 26px"></td></tr>'}
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
          <tr><td style="padding:20px 8px 0;font-size:12px;line-height:18px;color:#939EAC;text-align:center">
            ${escapeHtml(footer)}
          </td></tr>
          <tr><td style="padding:8px 8px 0;font-size:11px;line-height:16px;color:#6B7684;text-align:center">
            Rodatrampo é um sistema desenvolvido pela Vetta Locações (CNPJ 41.221.432/0001-00), que detém todos os direitos autorais.
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`
  const text = [
    'RODATRAMPO — Toda roda no controle.',
    '',
    l.title.toUpperCase(),
    '',
    ...l.blocks.map(blockText).flatMap((t) => [t, '']),
    ...(l.cta ? [`${l.cta.label}: ${l.cta.href}`, ''] : []),
    footer,
  ].join('\n')
  return { html, text }
}

function subscriptionFacts(d: EmailData): [string, string][] {
  const rows: [string, string][] = []
  if (d.monthly_price !== undefined) rows.push(['Mensalidade', formatBRL(d.monthly_price)])
  if (d.vehicles !== undefined && d.price_per_vehicle !== undefined) rows.push(['Cálculo', `${d.vehicles} veículo(s) × ${formatBRL(d.price_per_vehicle)}`])
  return rows
}

const payHint = (d: EmailData) => d.auto_billing
  ? 'Sua fatura está na tela de assinatura e também foi enviada pelo Asaas, nosso processador de pagamentos. Pague com Pix, boleto ou cartão.'
  : 'Na tela de assinatura, ative a cobrança automática e pague com Pix, boleto ou cartão. A liberação é imediata após a confirmação.'

/** Monta o e-mail de cada tipo a partir dos dados vindos do banco (platform_email_pending). */
export function renderEmail(kind: EmailKind, d: EmailData): RenderedEmail {
  const site = emailSiteUrl()
  const assinatura = `${site}/assinatura`
  const trialEnd = d.trial_ends_at ? formatDate(d.trial_ends_at) : ''
  let subject: string
  let layout: Omit<Layout, 'tenantName'>

  switch (kind) {
    case 'boas_vindas':
      subject = `Bem-vindo ao Rodatrampo, ${d.tenant_name}!`
      layout = {
        preheader: `Seu teste gratuito de ${d.trial_days ?? 7} dias começou. Veja como aproveitar.`,
        eyebrow: 'Conta criada',
        title: `${d.tenant_name} já está no Rodatrampo`,
        blocks: [
          { type: 'p', text: `Seu teste gratuito de ${d.trial_days ?? 7} dias começou${trialEnd ? ` e vai até ${trialEnd}` : ''}. Todos os recursos estão liberados.` },
          { type: 'p', text: 'Para começar com o pé direito:' },
          { type: 'steps', items: [
            'Complete os dados da empresa e envie sua logomarca (Configurações › Empresa).',
            'Cadastre seus veículos e motoristas.',
            'Crie a primeira locação: o Rodatrampo gera as parcelas, o contrato e os lembretes.',
          ] },
          { type: 'muted', text: 'Depois do teste, a mensalidade é calculada pelo número de veículos da frota. Você acompanha tudo na tela de assinatura.' },
        ],
        cta: { label: 'Abrir o Rodatrampo', href: `${site}/dashboard` },
      }
      break
    case 'teste_3_dias':
    case 'teste_ultimo_dia': {
      const last = kind === 'teste_ultimo_dia' || (d.days_left ?? 0) <= 1
      subject = last ? 'Último dia do seu teste no Rodatrampo' : `Seu teste no Rodatrampo termina em ${d.days_left} dias`
      layout = {
        preheader: last ? 'Garanta que sua equipe continue com acesso amanhã.' : `O teste gratuito vai até ${trialEnd}.`,
        eyebrow: last ? 'Último dia de teste' : 'Teste gratuito',
        title: last ? 'Seu teste termina hoje' : `Faltam ${d.days_left} dias de teste`,
        tone: last ? 'warning' : 'signal',
        blocks: [
          { type: 'p', text: `O teste gratuito de ${d.tenant_name} vai até ${trialEnd}. Para continuar usando sem interrupção, ative a assinatura.` },
          { type: 'facts', rows: [...subscriptionFacts(d), ['Fim do teste', trialEnd]] },
          { type: 'p', text: payHint(d) },
          { type: 'muted', text: 'Seus dados ficam guardados mesmo se o teste terminar: basta pagar para voltar de onde parou.' },
        ],
        cta: { label: d.auto_billing ? 'Ver minha fatura' : 'Ativar assinatura', href: assinatura },
      }
      break
    }
    case 'teste_encerrado':
      subject = 'Seu teste no Rodatrampo terminou'
      layout = {
        preheader: 'Seus dados estão guardados. Ative a assinatura para voltar.',
        eyebrow: 'Teste encerrado',
        title: 'Seu período de teste terminou',
        tone: 'warning',
        blocks: [
          { type: 'p', text: `O teste gratuito de ${d.tenant_name} terminou em ${trialEnd}. O acesso ao sistema está pausado, mas nada foi apagado.` },
          { type: 'facts', rows: subscriptionFacts(d) },
          { type: 'p', text: payHint(d) },
        ],
        cta: { label: 'Ativar assinatura', href: assinatura },
      }
      break
    case 'pagamento_recebido': {
      const months = d.months ?? 1
      subject = `Pagamento recebido: ${formatBRL(d.amount ?? 0)} · Rodatrampo`
      layout = {
        preheader: `Acesso liberado até ${d.period_end ? formatDate(d.period_end) : ''}. Obrigado!`,
        eyebrow: 'Pagamento confirmado',
        title: 'Recebemos seu pagamento',
        tone: 'positive',
        blocks: [
          { type: 'p', text: `Obrigado! O pagamento da assinatura de ${d.tenant_name} foi confirmado e o acesso está liberado.` },
          { type: 'facts', rows: [
            ['Valor', formatBRL(d.amount ?? 0)],
            ['Pago em', d.paid_on ? formatDate(d.paid_on) : '—'],
            ['Forma', METHODS[d.method ?? ''] ?? '—'],
            ['Período', `${d.period_start ? formatDate(d.period_start) : ''} a ${d.period_end ? formatDate(d.period_end) : ''}${months > 1 ? ` (${months} meses)` : ''}`],
          ] },
          { type: 'muted', text: 'Guarde este e-mail como comprovante. O histórico fica na tela de assinatura.' },
        ],
        cta: { label: 'Abrir o Rodatrampo', href: `${site}/dashboard` },
      }
      break
    }
    case 'acesso_bloqueado':
      subject = 'Acesso ao Rodatrampo bloqueado por falta de pagamento'
      layout = {
        preheader: 'Seus dados estão guardados. Pague a mensalidade para liberar o acesso.',
        eyebrow: 'Acesso bloqueado',
        title: 'O acesso da sua locadora foi bloqueado',
        tone: 'warning',
        blocks: [
          { type: 'p', text: `A mensalidade de ${d.tenant_name} venceu${d.paid_until ? ` (período pago até ${formatDate(d.paid_until)})` : ''} e a tolerância de ${d.grace_days ?? 0} dia(s) terminou. O acesso está bloqueado, mas nenhum dado foi apagado.` },
          { type: 'facts', rows: subscriptionFacts(d) },
          { type: 'p', text: payHint(d) },
        ],
        cta: { label: d.auto_billing ? 'Pagar fatura' : 'Regularizar assinatura', href: assinatura },
      }
      break
  }

  const contact = d.contact_email ? [{ type: 'muted' as const, text: `Dúvidas? Escreva para ${d.contact_email}.` }] : []
  const { html, text } = renderLayout({ ...layout, blocks: [...layout.blocks, ...contact], tenantName: d.tenant_name })
  return { subject, html, text }
}
