import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const rpc = vi.fn()
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }))
vi.mock('next/server', () => ({ after: (fn: () => unknown) => fn() }))

import { RESEND_API_URL, sendEmail } from '@/lib/integrations/resend'
import { escapeHtml, renderEmail, type EmailKind } from '@/modules/emails/templates'
import { processPendingEmails } from '@/modules/emails/service'
import { POST as processPOST } from '@/app/integracoes/emails/processar/route'

const KEY = 're_test_123'
const base = { tenant_name: 'Locadora <Teste> & Cia', monthly_price: 59.8, vehicles: 2, price_per_vehicle: 29.9, grace_days: 5, contact_email: 'vettaglobal@gmail.com' }

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  rpc.mockReset()
})

describe('E-mails: modelos', () => {
  const cases: [EmailKind, Record<string, unknown>, RegExp][] = [
    ['boas_vindas', { trial_ends_at: '2027-01-03T23:59:00-03:00', trial_days: 7 }, /Bem-vindo ao Rodatrampo/],
    ['teste_3_dias', { trial_ends_at: '2027-01-03T23:59:00-03:00', days_left: 3 }, /termina em 3 dias/],
    ['teste_ultimo_dia', { trial_ends_at: '2027-01-03T23:59:00-03:00', days_left: 0 }, /Último dia/],
    ['teste_encerrado', { trial_ends_at: '2027-01-03T23:59:00-03:00' }, /terminou/],
    ['pagamento_recebido', { amount: 59.8, paid_on: '2027-01-02', period_start: '2027-01-04', period_end: '2027-02-03', method: 'pix', months: 1 }, /Pagamento recebido/],
    ['acesso_bloqueado', { paid_until: '2027-01-03' }, /bloqueado/],
  ]
  it.each(cases)('%s: assunto, HTML e texto', (kind, extra, subject) => {
    const e = renderEmail(kind, { ...base, ...extra })
    expect(e.subject).toMatch(subject)
    expect(e.html).toMatch(/^<!doctype html>/)
    expect(e.html).toContain('https://rodatrampo.com/brand/rodatrampo-logo-email.png')
    expect(e.text).toContain('https://rodatrampo.com/')
    expect(e.text).toContain('vettaglobal@gmail.com')
  })
  it('escapa o nome da locadora no HTML (sem injeção)', () => {
    const e = renderEmail('boas_vindas', base)
    expect(e.html).toContain('Locadora &lt;Teste&gt; &amp; Cia')
    expect(e.html).not.toContain('<Teste>')
    expect(escapeHtml(`"'<>&`)).toBe('&quot;&#39;&lt;&gt;&amp;')
  })
  it('datas no fuso de Brasília e valores em reais', () => {
    const e = renderEmail('pagamento_recebido', { ...base, amount: 59.8, paid_on: '2027-01-02', period_start: '2027-01-04', period_end: '2027-02-03', method: 'pix' })
    expect(e.text).toMatch(/Valor: R\$\s59,80/)
    expect(e.text).toContain('Período: 04/01/2027 a 03/02/2027')
    expect(e.text).toContain('Forma: Pix')
    expect(renderEmail('teste_3_dias', { ...base, trial_ends_at: '2027-01-03T23:59:00-03:00', days_left: 3 }).text).toContain('03/01/2027')
  })
  it('com cobrança automática, aponta para a fatura', () => {
    expect(renderEmail('acesso_bloqueado', { ...base, auto_billing: true }).text).toMatch(/Pagar fatura: https:\/\/rodatrampo\.com\/assinatura/)
    expect(renderEmail('acesso_bloqueado', { ...base, auto_billing: false }).text).toMatch(/Regularizar assinatura: https:\/\/rodatrampo\.com\/assinatura/)
  })
  it('EMAIL_SITE_URL muda os links', () => {
    vi.stubEnv('EMAIL_SITE_URL', 'https://homolog.rodatrampo.com/')
    expect(renderEmail('boas_vindas', base).text).toContain('https://homolog.rodatrampo.com/dashboard')
  })
})

describe('E-mails: Resend', () => {
  it('sem chave não envia (nunca simula)', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    const f = vi.fn<typeof fetch>()
    expect(await sendEmail({ to: ['a@b.com'], subject: 's', html: 'h', text: 't' }, f)).toMatchObject({ ok: false, retryable: false })
    expect(f).not.toHaveBeenCalled()
  })
  it('envia com remetente, idempotência e tags', async () => {
    vi.stubEnv('RESEND_API_KEY', KEY)
    const f = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ id: 'msg_1' }), { status: 200 }))
    const r = await sendEmail({ to: ['a@b.com'], subject: 'Assunto', html: '<p>x</p>', text: 'x', idempotencyKey: 'k-1', replyTo: 'r@b.com', tags: { tipo: 'boas_vindas' } }, f)
    expect(r).toEqual({ ok: true, id: 'msg_1' })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe(RESEND_API_URL)
    const headers = init?.headers as Record<string, string>
    expect(headers.Authorization).toBe(`Bearer ${KEY}`)
    expect(headers['Idempotency-Key']).toBe('k-1')
    expect(JSON.parse(String(init?.body))).toMatchObject({
      from: 'Rodatrampo <nao-responda@rodatrampo.com>', to: ['a@b.com'], reply_to: 'r@b.com', tags: [{ name: 'tipo', value: 'boas_vindas' }],
    })
  })
  it('domínio não verificado: erro definitivo com a mensagem do Resend; 429/5xx: tentar de novo', async () => {
    vi.stubEnv('RESEND_API_KEY', KEY)
    const forbidden = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ message: 'The rodatrampo.com domain is not verified.' }), { status: 403 }))
    expect(await sendEmail({ to: ['a@b.com'], subject: 's', html: 'h', text: 't' }, forbidden))
      .toEqual({ ok: false, retryable: false, error: 'Resend recusou (403): The rodatrampo.com domain is not verified.' })
    const busy = vi.fn<typeof fetch>(async () => new Response('{}', { status: 429 }))
    expect(await sendEmail({ to: ['a@b.com'], subject: 's', html: 'h', text: 't' }, busy)).toMatchObject({ ok: false, retryable: true })
  })
})

describe('E-mails: processador', () => {
  const pending = [
    { tenant_id: 't1', kind: 'boas_vindas', ref: '1', recipients: ['dono@x.com'], data: { tenant_name: 'Locadora X', trial_days: 7 } },
    { tenant_id: 't2', kind: 'boas_vindas', ref: '1', recipients: ['outra@x.com'], data: { tenant_name: 'Locadora Y' } },
  ]
  it('envia os pendentes reservados, pula os já reservados e registra o resultado', async () => {
    vi.stubEnv('RESEND_API_KEY', KEY)
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ id: 'msg_9' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    rpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
      if (fn === 'platform_email_pending') return { data: pending, error: null }
      if (fn === 'platform_email_claim') return { data: args.p_tenant === 't1' ? 'claim-1' : null, error: null }
      return { data: null, error: null }
    })
    expect(await processPendingEmails()).toEqual({ configured: true, pending: 2, sent: 1, failed: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('platform_email_result', { p_id: 'claim-1', p_ok: true, p_provider_id: 'msg_9', p_error: '' })
  })
  it('sem Resend configurado não consulta nada', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    expect(await processPendingEmails()).toMatchObject({ configured: false, sent: 0 })
    expect(rpc).not.toHaveBeenCalled()
  })
  it('rota exige o segredo do agendador', async () => {
    vi.stubEnv('EMAIL_CRON_SECRET', 'e'.repeat(40))
    const req = (s?: string) => new Request('https://rodatrampo.com/integracoes/emails/processar', { method: 'POST', headers: s ? { 'x-vetta-cron': s } : {} })
    expect((await processPOST(req())).status).toBe(401)
    expect((await processPOST(req('x'.repeat(40)))).status).toBe(401)
    vi.stubEnv('RESEND_API_KEY', '')
    expect((await processPOST(req('e'.repeat(40)))).status).toBe(503)
  })
})
