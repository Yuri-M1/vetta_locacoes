import { createHash, createHmac, generateKeyPairSync, verify } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { getMetaTemplates, getWhatsappProvider, vonageWebhookConfig, whatsappStatus } from '@/lib/integrations/whatsapp'
import { WhatsappError } from '@/lib/integrations/whatsapp/types'
import { VonageWhatsapp } from '@/lib/integrations/whatsapp/vonage'
import { normalizePem, signVonageJwt, VonageAuth, vonageProblem } from '@/lib/integrations/whatsapp/vonage-auth'
import { VonageTemplates } from '@/lib/integrations/whatsapp/vonage-templates'
import { parseVonageWebhook, verifyVonageSignature } from '@/modules/messages/vonage-webhook'

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})
const b64url = (s: string) => Buffer.from(s).toString('base64url')
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }))
}
const basic = new VonageAuth({ kind: 'basic', apiKey: 'key123', apiSecret: 'secret456' })
const provider = (fetchImpl: typeof fetch, templateName: string | null = null) =>
  new VonageWhatsapp({ auth: basic, from: '15550001234', messagesUrl: 'https://api.nexmo.com/v1/messages', templateName, templateLanguage: 'pt_BR' }, fetchImpl)
const sentBody = (f: ReturnType<typeof fakeFetch>) => JSON.parse(String(f.mock.calls[0][1]?.body))

describe('Vonage: autenticação', () => {
  it('assina o JWT da aplicação com RS256 (chave com "\\n" literal também serve)', async () => {
    const token = await signVonageJwt('app-1', privateKey.replace(/\n/g, '\\n'), 1_800_000_000)
    const [h, p, s] = token.split('.')
    expect(decode(h)).toEqual({ alg: 'RS256', typ: 'JWT' })
    const claims = decode(p)
    expect(claims).toMatchObject({ application_id: 'app-1', iat: 1_800_000_000, exp: 1_800_000_900 })
    expect(claims.jti).toMatch(/^[0-9a-f-]{36}$/)
    expect(verify('RSA-SHA256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, 'base64url'))).toBe(true)
  })

  it('recusa chave PKCS#1 ou texto que não é chave e monta o Basic', async () => {
    await expect(signVonageJwt('a', '-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----')).rejects.toThrow(/PKCS#1/)
    await expect(signVonageJwt('a', 'não é chave')).rejects.toThrow(WhatsappError)
    expect(await basic.header()).toBe(`Basic ${Buffer.from('key123:secret456').toString('base64')}`)
    expect(normalizePem('"a\\nb"')).toBe('a\nb')
  })

  it('reaproveita o JWT enquanto vale', async () => {
    const auth = new VonageAuth({ kind: 'jwt', applicationId: 'app-1', privateKey })
    const first = await auth.header()
    expect(first).toMatch(/^Bearer /)
    expect(await auth.header()).toBe(first)
  })

  it('lê o erro RFC 7807 com o código no fim do type', () => {
    expect(vonageProblem({ type: 'https://developer.vonage.com/api-errors/messages#1340', title: 'Outside of the allowed window', instance: 'x1' }, 422))
      .toEqual({ code: '1340', detail: 'código 1340 · Outside of the allowed window · instância x1' })
    expect(vonageProblem({}, 500)).toEqual({ code: null, detail: 'HTTP 500' })
  })
})

describe('Vonage: envio pelo WhatsApp', () => {
  it('texto livre vai como message_type text com o número da empresa', async () => {
    const f = fakeFetch(202, { message_uuid: 'uuid-1' })
    expect(await provider(f).sendText({ to: '+55 (11) 98765-4321', body: ' Olá! ' })).toEqual({ messageId: 'uuid-1' })
    expect(f.mock.calls[0][0]).toBe('https://api.nexmo.com/v1/messages')
    expect(new Headers(f.mock.calls[0][1]?.headers).get('authorization')).toMatch(/^Basic /)
    expect(sentBody(f)).toEqual({ channel: 'whatsapp', from: '15550001234', to: '5511987654321', message_type: 'text', text: 'Olá!' })
  })

  it('modelo aprovado vai como custom template com os parâmetros do corpo', async () => {
    const f = fakeFetch(202, { message_uuid: 'uuid-2' })
    await provider(f).sendTemplate({ to: '5511987654321', name: 'lembrete_pagamento_semanal', language: 'pt_BR', params: ['Ana', 'linha\nquebrada'] })
    expect(sentBody(f)).toMatchObject({
      message_type: 'custom',
      custom: {
        type: 'template',
        template: {
          name: 'lembrete_pagamento_semanal',
          language: { policy: 'deterministic', code: 'pt_BR' },
          components: [{ type: 'body', parameters: [{ type: 'text', text: 'Ana' }, { type: 'text', text: 'linha quebrada' }] }],
        },
      },
    })
    const g = fakeFetch(202, { message_uuid: 'uuid-3' })
    await provider(g).sendTemplate({ to: '5511987654321', name: 'boas_vindas', language: 'pt_BR', params: [] })
    expect(sentBody(g).custom.template.components).toBeUndefined()
  })

  it('documento: por link temporário, com modelo de cabeçalho ou como arquivo com legenda', async () => {
    const doc = { to: '5511987654321', file: new Uint8Array([1]), fileName: 'CTR-000001-v1.pdf', caption: 'Segue o contrato', templateParams: ['Ana', 'CTR-000001'], fileUrl: 'https://x.supabase.co/sign/c.pdf?token=t' }
    const f = fakeFetch(202, { message_uuid: 'uuid-4' })
    await provider(f, 'contrato_locacao').sendDocument(doc)
    expect(sentBody(f).custom.template.components[0]).toEqual({
      type: 'header', parameters: [{ type: 'document', document: { link: doc.fileUrl, filename: 'CTR-000001-v1.pdf' } }],
    })
    const g = fakeFetch(202, { message_uuid: 'uuid-5' })
    await provider(g).sendDocument(doc)
    expect(sentBody(g)).toMatchObject({ message_type: 'file', file: { url: doc.fileUrl, name: 'CTR-000001-v1.pdf', caption: 'Segue o contrato' } })
    await expect(provider(g).sendDocument({ ...doc, fileUrl: undefined })).rejects.toThrow(/link temporário/)
  })

  it('traduz os erros da Vonage e recusa número inválido sem chamar a API', async () => {
    const window = fakeFetch(422, { type: 'https://developer.vonage.com/api-errors/messages#1340', title: 'Outside of the allowed window', instance: 'i' })
    await expect(provider(window).sendText({ to: '5511987654321', body: 'oi' })).rejects.toThrow(/janela de 24 horas/)
    await expect(provider(fakeFetch(401, { type: 'x', title: 'Unauthorized', instance: 'i' })).sendText({ to: '5511987654321', body: 'oi' }))
      .rejects.toThrow(/exige o JWT da aplicação/)
    const jwtProvider = new VonageWhatsapp({ auth: new VonageAuth({ kind: 'jwt', applicationId: 'app-1', privateKey }), from: '15550001234', messagesUrl: 'https://api.nexmo.com/v1/messages', templateName: null, templateLanguage: 'pt_BR' },
      fakeFetch(401, { type: 'x', title: 'Unauthorized', instance: 'i' }))
    await expect(jwtProvider.sendText({ to: '5511987654321', body: 'oi' })).rejects.toThrow(/par gerado por último/)
    const none = fakeFetch(202, {})
    await expect(provider(none).sendText({ to: '123', body: 'oi' })).rejects.toThrow(/inválido/)
    expect(none).not.toHaveBeenCalled()
    await expect(provider(none).sendText({ to: '5511987654321', body: 'oi' })).rejects.toThrow(/identificação/)
  })
})

describe('Vonage: modelos do WhatsApp', () => {
  const jwtAuth = new VonageAuth({ kind: 'jwt', applicationId: 'app-1', privateKey })
  const base = 'https://api.nexmo.com/v2/whatsapp-manager/wabas/345688589250625/templates'

  it('lista com paginação, busca pelo nome exato e idioma e usa JWT', async () => {
    const pages = [
      { paging: { next: `${base}?after=MjQZD` }, templates: [{ id: '1', name: 'lembrete', language: 'pt_BR', status: 'APPROVED', category: 'UTILITY', components: [{ type: 'BODY', text: 'Olá {{1}}' }] }] },
      { templates: [{ id: '2', name: 'lembrete_2', language: 'pt_BR', status: 'PENDING', category: 'UTILITY', components: [{ type: 'HEADER', format: 'DOCUMENT' }, { type: 'BODY', text: 'x' }] }] },
    ]
    const f = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(pages.shift())))
    const store = new VonageTemplates({ auth: jwtAuth, wabaId: '345688589250625' }, f)
    const list = await store.list()
    expect(list.map((t) => [t.name, t.status, t.body, t.headerFormat])).toEqual([['lembrete', 'APPROVED', 'Olá {{1}}', null], ['lembrete_2', 'PENDING', 'x', 'DOCUMENT']])
    expect(f.mock.calls[0][0]).toBe(`${base}?limit=100`)
    expect(f.mock.calls[1][0]).toBe(`${base}?after=MjQZD`)
    expect(new Headers(f.mock.calls[0][1]?.headers).get('authorization')).toMatch(/^Bearer /)

    const g = fakeFetch(200, { templates: [{ name: 'lembrete_x', language: 'pt_BR' }, { name: 'lembrete', language: 'en' }, { name: 'lembrete', language: 'pt_BR', status: 'APPROVED' }] })
    expect((await new VonageTemplates({ auth: jwtAuth, wabaId: '345688589250625' }, g).find('lembrete', 'pt_BR'))?.status).toBe('APPROVED')
  })

  it('cria o modelo com exemplos e recusa paginação para outro endereço', async () => {
    const f = fakeFetch(200, { id: '408766354711449' })
    const store = new VonageTemplates({ auth: jwtAuth, wabaId: '345688589250625' }, f)
    expect(await store.create({ name: 'lembrete', language: 'pt_BR', category: 'UTILITY', body: 'Olá {{1}}', examples: ['Ana'] }))
      .toEqual({ id: '408766354711449', status: 'PENDING' })
    expect(sentBody(f)).toEqual({ name: 'lembrete', language: 'pt_BR', category: 'UTILITY', components: [{ type: 'BODY', text: 'Olá {{1}}', example: { body_text: [['Ana']] } }] })

    const evil = fakeFetch(200, { paging: { next: 'https://evil.example/steal' }, templates: [] })
    await expect(new VonageTemplates({ auth: jwtAuth, wabaId: '345688589250625' }, evil).list()).rejects.toThrow(/inesperado/)
  })
})

describe('Vonage: webhook', () => {
  const secret = 'assinatura-secreta-da-conta-123'
  function signed(body: string, opts: { secret?: string; alg?: string; hash?: string; exp?: number } = {}) {
    const h = b64url(JSON.stringify({ alg: opts.alg ?? 'HS256', typ: 'JWT' }))
    const p = b64url(JSON.stringify({ iat: 1_800_000_000, jti: 'j', payload_hash: opts.hash ?? createHash('sha256').update(body).digest('hex'), ...(opts.exp ? { exp: opts.exp } : {}) }))
    const s = createHmac('sha256', opts.secret ?? secret).update(`${h}.${p}`).digest('base64url')
    return `Bearer ${h}.${p}.${s}`
  }
  const body = JSON.stringify({ channel: 'whatsapp', message_uuid: 'u1', status: 'delivered', from: '15550001234', to: '5511987654321', timestamp: '2026-12-23T12:00:00.000Z' })

  it('aceita só JWT HS256 assinado com a signature secret e com o hash do corpo', () => {
    const now = 1_800_000_100
    expect(verifyVonageSignature(body, signed(body), secret, now)).toBe(true)
    expect(verifyVonageSignature(body, signed(body, { secret: 'outra' }), secret, now)).toBe(false)
    expect(verifyVonageSignature(`${body} `, signed(body), secret, now)).toBe(false)
    expect(verifyVonageSignature(body, signed(body, { alg: 'none' }), secret, now)).toBe(false)
    expect(verifyVonageSignature(body, signed(body, { exp: now - 1000 }), secret, now)).toBe(false)
    expect(verifyVonageSignature(body, null, secret, now)).toBe(false)
    expect(verifyVonageSignature(body, 'Basic abc', secret, now)).toBe(false)
  })

  it('converte status da Vonage para os do sistema, com o motivo da falha', () => {
    const at = '2026-12-23T12:00:00.000Z'
    const ev = (status: string, extra = {}) => parseVonageWebhook({ channel: 'whatsapp', message_uuid: 'u1', status, from: '15550001234', to: '55119', timestamp: at, ...extra }, '15550001234')
    expect(ev('submitted').statuses).toEqual([{ providerId: 'u1', status: 'sent', at, error: null }])
    expect(ev('delivered').statuses[0].status).toBe('delivered')
    expect(ev('read').statuses[0].status).toBe('read')
    expect(ev('rejected', { error: { type: 'https://developer.vonage.com/api-errors/messages#1340', title: 'Outside of the allowed window', instance: 'i' } }).statuses[0])
      .toMatchObject({ status: 'failed', error: 'código 1340 · Outside of the allowed window' })
    expect(ev('undeliverable').statuses[0].status).toBe('failed')
    expect(ev('accepted').statuses).toEqual([])
  })

  it('mensagens recebidas: texto, resposta, mídia vira rótulo; ignora outros números e canais', () => {
    const inbound = (extra: Record<string, unknown>, to = '15550001234') =>
      parseVonageWebhook({ channel: 'whatsapp', message_uuid: 'm1', from: '5511987654321', to, timestamp: '2026-12-23T12:00:00Z', ...extra }, '15550001234').inbound
    expect(inbound({ message_type: 'text', text: 'Paguei hoje' })).toEqual([{ providerId: 'm1', from: '5511987654321', body: 'Paguei hoje', at: '2026-12-23T12:00:00.000Z' }])
    expect(inbound({ message_type: 'reply', reply: { id: 'b1', title: 'Sim' } })[0].body).toBe('Sim')
    expect(inbound({ message_type: 'image', image: { url: 'https://x/y.jpg' } })[0].body).toBe('[imagem]')
    expect(inbound({ message_type: 'reaction', reaction: { action: 'react', emoji: '👍' } })[0].body).toBe('[reação: 👍]')
    expect(inbound({ message_type: 'text', text: 'oi' }, '5511000000000')).toEqual([])
    expect(parseVonageWebhook({ channel: 'sms', message_uuid: 'm1', message_type: 'text', text: 'oi', from: '5511987654321' })).toEqual({ statuses: [], inbound: [] })
  })
})

describe('Vonage: configuração pelo ambiente', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('pede credenciais e número; com API key e secret envia mas não consulta modelos', () => {
    vi.stubEnv('WHATSAPP_PROVIDER', 'vonage')
    vi.stubEnv('VONAGE_APPLICATION_ID', '')
    vi.stubEnv('VONAGE_PRIVATE_KEY', '')
    vi.stubEnv('VONAGE_API_KEY', 'abc12345')
    vi.stubEnv('VONAGE_API_SECRET', '')
    vi.stubEnv('VONAGE_WHATSAPP_NUMBER', '')
    const status = whatsappStatus()
    expect(status.configured).toBe(false)
    expect(!status.configured && status.missing).toEqual(['VONAGE_APPLICATION_ID e VONAGE_PRIVATE_KEY (ou VONAGE_API_KEY e VONAGE_API_SECRET)', 'VONAGE_WHATSAPP_NUMBER'])
    expect(getWhatsappProvider()).toBeNull()

    vi.stubEnv('VONAGE_API_SECRET', 'segredo')
    vi.stubEnv('VONAGE_WHATSAPP_NUMBER', '+1 555 000 1234')
    vi.stubEnv('VONAGE_WABA_ID', '345688589250625')
    expect(whatsappStatus()).toMatchObject({ configured: true, provider: 'vonage', label: 'WhatsApp Business (Vonage)' })
    expect(getWhatsappProvider()).toBeInstanceOf(VonageWhatsapp)
    expect(getMetaTemplates()).toBeNull()
  })

  it('JWT habilita os modelos; endereço fora da Vonage é recusado; webhook exige a signature secret', () => {
    vi.stubEnv('WHATSAPP_PROVIDER', 'vonage')
    vi.stubEnv('VONAGE_APPLICATION_ID', 'app-1')
    vi.stubEnv('VONAGE_PRIVATE_KEY', privateKey)
    vi.stubEnv('VONAGE_WHATSAPP_NUMBER', '15550001234')
    vi.stubEnv('VONAGE_WABA_ID', '345688589250625')
    vi.stubEnv('VONAGE_MESSAGES_API_URL', 'https://messages-sandbox.nexmo.com/v1/messages')
    expect(whatsappStatus().configured).toBe(true)
    expect(getMetaTemplates()).toBeInstanceOf(VonageTemplates)

    vi.stubEnv('VONAGE_MESSAGES_API_URL', 'https://evil.example/v1/messages')
    expect(whatsappStatus().configured).toBe(false)

    vi.stubEnv('VONAGE_SIGNATURE_SECRET', '')
    expect(vonageWebhookConfig()).toBeNull()
    vi.stubEnv('VONAGE_SIGNATURE_SECRET', 'assinatura-secreta-da-conta-123')
    expect(vonageWebhookConfig()).toEqual({ signatureSecret: 'assinatura-secreta-da-conta-123', number: '15550001234' })
  })
})

describe('número de WhatsApp para envio', async () => {
  const { whatsappNumber } = await import('@/lib/integrations/whatsapp/phone')

  it('acrescenta o DDI 55 a números só com DDD + número', () => {
    expect(whatsappNumber('(11) 98765-4321')).toBe('5511987654321')
    expect(whatsappNumber('11 3333-4444')).toBe('551133334444')
    expect(whatsappNumber('(55) 99123-4567')).toBe('5555991234567') // DDD 55 (RS)
  })

  it('mantém quem já tem DDI (inclusive estrangeiros) e tira o prefixo 00', () => {
    expect(whatsappNumber('+55 11 98765-4321')).toBe('5511987654321')
    expect(whatsappNumber('5511987654321')).toBe('5511987654321')
    expect(whatsappNumber('0055 11 98765 4321')).toBe('5511987654321')
    expect(whatsappNumber('+1 262 555 0100')).toBe('12625550100')
    expect(whatsappNumber('1 262 555 0100')).toBe('12625550100') // 11 dígitos sem 9 depois do "DDD": não é celular brasileiro
  })

  it('recusa números incompletos ou com DDD inexistente', () => {
    for (const v of ['', '123', '98765-4321', '5501987654321', '+55 11 1234']) expect(() => whatsappNumber(v)).toThrow(WhatsappError)
  })
})
