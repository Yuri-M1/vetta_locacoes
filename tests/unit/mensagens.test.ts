import { createHmac } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { MetaCloudWhatsapp, templateText } from '@/lib/integrations/whatsapp/meta-cloud'
import { WhatsappError } from '@/lib/integrations/whatsapp/types'
import { parseWebhook, verifyMetaSignature } from '@/modules/messages/webhook'
import {
  asVariables, freeVariableNumbers, placeholderNumbers, previewMessage, renderMessage, templateBodyProblem,
} from '@/modules/messages/variables'
import { dispatchSchema, messageTemplateSchema } from '@/schemas/messages'

describe('variáveis dos modelos de mensagem', () => {
  it('lê as variáveis numeradas do texto', () => {
    expect(placeholderNumbers('Olá {{1}}, vence {{ 2 }}. {{1}}!')).toEqual([1, 2])
    expect(placeholderNumbers('Sem variáveis')).toEqual([])
  })

  it('exige numeração em sequência e uma origem por variável (mesma regra do banco)', () => {
    expect(templateBodyProblem('Olá {{1}}, {{2}}', ['motorista.primeiro_nome', 'parcela.proximo_vencimento'])).toBeNull()
    expect(templateBodyProblem('Olá {{1}} {{3}}', ['livre', 'livre'])).toMatch(/sequência/)
    expect(templateBodyProblem('Olá {{2}}', ['livre'])).toMatch(/sequência/)
    expect(templateBodyProblem('Olá {{1}}', [])).toMatch(/origem/)
    expect(templateBodyProblem('Olá', ['livre'])).toMatch(/não usa variáveis/)
    expect(templateBodyProblem('Olá {{1}}', ['senha.gov'])).toMatch(/inválido/)
  })

  it('monta a prévia com exemplos e textos livres', () => {
    const body = 'Olá, {{1}}! {{2}} Vencimento: {{3}}.'
    const vars = ['motorista.primeiro_nome', 'livre', 'parcela.proximo_vencimento']
    expect(previewMessage(body, vars, { 2: 'Lembrete.' })).toBe('Olá, Ana! Lembrete. Vencimento: 05/01/2027.')
    expect(previewMessage(body, vars)).toContain('[texto 2]')
    expect(freeVariableNumbers(vars)).toEqual([2])
    expect(renderMessage('{{1}} e {{2}}', ['a'])).toBe('a e {{2}}')
    expect(asVariables(['livre', 3, null])).toEqual(['livre'])
    expect(asVariables(null)).toEqual([])
  })
})

describe('validação de modelos e disparos', () => {
  const template = {
    label: 'Lembrete de vencimento', meta_name: 'lembrete_vencimento', language: 'pt_BR', category: 'utilidade',
    body: 'Olá, {{1}}! Sua parcela vence em {{2}}.', variables: ['motorista.primeiro_nome', 'parcela.proximo_vencimento'], active: true,
  }

  it('aceita modelo válido e recusa nome fora do padrão da Meta ou variáveis sem origem', () => {
    expect(messageTemplateSchema.safeParse(template).success).toBe(true)
    expect(messageTemplateSchema.safeParse({ ...template, meta_name: 'Lembrete Vencimento' }).success).toBe(false)
    const r = messageTemplateSchema.safeParse({ ...template, variables: ['motorista.primeiro_nome'] })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].path).toEqual(['body'])
  })

  const base = {
    title: 'Lembrete', template_id: '7b0c5f0e-3a43-4a8f-9c5e-1d2b3c4d5e6f', values: {}, audience: 'motoristas',
    driver_ids: ['0b1a2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'], recurrence: 'semanal', starts_at: '', until: '',
  } as const

  it('"enviar agora" vira envio único imediato', () => {
    const r = dispatchSchema.parse({ ...base, when: 'agora' })
    expect(r.sendNow).toBe(true)
    expect(r.recurrence).toBe('unica')
    expect(r.until).toBeNull()
    expect(Math.abs(Date.parse(r.starts_at) - Date.now())).toBeLessThan(5000)
  })

  it('programado: converte horário de Brasília, mantém a repetição e valida datas', () => {
    const r = dispatchSchema.parse({ ...base, when: 'agendar', starts_at: '2099-03-10T09:00', until: '2099-06-30' })
    expect(r.starts_at).toBe('2099-03-10T12:00:00.000Z')
    expect(r.recurrence).toBe('semanal')
    expect(r.until).toBe('2099-06-30')
    expect(dispatchSchema.safeParse({ ...base, when: 'agendar', starts_at: '2020-01-01T09:00' }).success).toBe(false)
    expect(dispatchSchema.safeParse({ ...base, when: 'agendar', starts_at: '2099-03-10T09:00', until: '2099-03-01' }).success).toBe(false)
  })

  it('exige motorista quando o público é "motoristas escolhidos" e ignora a lista nos grupos', () => {
    expect(dispatchSchema.safeParse({ ...base, when: 'agora', driver_ids: [] }).success).toBe(false)
    const r = dispatchSchema.parse({ ...base, when: 'agora', audience: 'parcela_vencida' })
    expect(r.driver_ids).toEqual([])
  })
})

describe('webhook da Meta', () => {
  const secret = 'app-secret-de-teste'
  const sign = (body: string) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`

  it('valida a assinatura X-Hub-Signature-256', () => {
    const body = '{"object":"whatsapp_business_account"}'
    expect(verifyMetaSignature(body, sign(body), secret)).toBe(true)
    expect(verifyMetaSignature(body + ' ', sign(body), secret)).toBe(false)
    expect(verifyMetaSignature(body, sign(body), 'outro')).toBe(false)
    expect(verifyMetaSignature(body, null, secret)).toBe(false)
    expect(verifyMetaSignature(body, 'sha1=abc', secret)).toBe(false)
  })

  const payload = (value: Record<string, unknown>) => ({
    object: 'whatsapp_business_account',
    entry: [{ id: 'waba', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: '123' }, ...value } }] }],
  })

  it('extrai status de entrega com o motivo da falha', () => {
    const events = parseWebhook(payload({
      statuses: [
        { id: 'wamid.A', status: 'delivered', timestamp: '1767225600', recipient_id: '5511987654321' },
        { id: 'wamid.B', status: 'failed', timestamp: '1767225600', errors: [{ code: 131026, title: 'Message undeliverable' }] },
        { id: 'wamid.C', status: 'deleted', timestamp: '1767225600' },
      ],
    }), '123')
    expect(events.statuses).toEqual([
      { providerId: 'wamid.A', status: 'delivered', at: '2026-01-01T00:00:00.000Z', error: null },
      { providerId: 'wamid.B', status: 'failed', at: '2026-01-01T00:00:00.000Z', error: 'código 131026 · Message undeliverable' },
    ])
  })

  it('extrai mensagens recebidas; mídia vira rótulo (não é baixada)', () => {
    const events = parseWebhook(payload({
      contacts: [{ wa_id: '556199999999', profile: { name: 'X' } }],
      messages: [
        { from: '556199999999', id: 'wamid.T', timestamp: '1767225600', type: 'text', text: { body: 'Olá, paguei!' } },
        { from: '556199999999', id: 'wamid.I', timestamp: '1767225600', type: 'image', image: { id: 'm1', caption: 'comprovante' } },
        { from: '556199999999', id: 'wamid.B', timestamp: '1767225600', type: 'button', button: { text: 'SAIR', payload: 'x' } },
        { from: '556199999999', id: 'wamid.S', timestamp: '1767225600', type: 'system', system: { body: 'mudou de número' } },
      ],
    }), '123')
    expect(events.inbound.map((m) => m.body)).toEqual(['Olá, paguei!', '[imagem] comprovante', 'SAIR'])
    expect(events.inbound[0]).toMatchObject({ providerId: 'wamid.T', from: '556199999999', at: '2026-01-01T00:00:00.000Z' })
  })

  it('ignora outros números da conta e outros objetos', () => {
    const p = payload({ messages: [{ from: '556199999999', id: 'wamid.T', timestamp: '1', type: 'text', text: { body: 'oi' } }] })
    expect(parseWebhook(p, '999').inbound).toEqual([])
    expect(parseWebhook(p, null).inbound).toHaveLength(1)
    expect(parseWebhook({ object: 'page', entry: [] })).toEqual({ statuses: [], inbound: [] })
    expect(parseWebhook('lixo')).toEqual({ statuses: [], inbound: [] })
  })
})

describe('WhatsApp Cloud API: modelos e texto', () => {
  const config = { accessToken: 'tok', phoneNumberId: '123', apiVersion: 'v23.0', templateName: null, templateLanguage: 'pt_BR' }
  const ok = () => new Response(JSON.stringify({ messages: [{ id: 'wamid.9' }] }))

  it('envia modelo aprovado com os parâmetros do corpo', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(ok())
    const provider = new MetaCloudWhatsapp(config, fetchMock as unknown as typeof fetch)
    await expect(provider.sendTemplate({ to: '+55 61 98888-7777', name: 'lembrete', language: 'pt_BR', params: ['Ana', 'linha 1\nlinha 2'] }))
      .resolves.toEqual({ messageId: 'wamid.9' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://graph.facebook.com/v23.0/123/messages')
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: 'whatsapp', recipient_type: 'individual', to: '5561988887777', type: 'template',
      template: { name: 'lembrete', language: { code: 'pt_BR' }, components: [{ type: 'body', parameters: [{ type: 'text', text: 'Ana' }, { type: 'text', text: 'linha 1 linha 2' }] }] },
    })
  })

  it('modelo sem variáveis não envia componentes; texto livre vai como text', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(ok()).mockResolvedValueOnce(ok())
    const provider = new MetaCloudWhatsapp(config, fetchMock as unknown as typeof fetch)
    await provider.sendTemplate({ to: '+5561988887777', name: 'boas_vindas', language: 'pt_BR', params: [] })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).template).toEqual({ name: 'boas_vindas', language: { code: 'pt_BR' } })
    await provider.sendText({ to: '+5561988887777', body: '  Recebido, obrigado!  ' })
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toMatchObject({ type: 'text', text: { preview_url: false, body: 'Recebido, obrigado!' } })
  })

  it('recusa número inválido sem chamar a Meta e traduz a janela de 24 h', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 131047, message: 'Re-engagement message' } }), { status: 400 }))
    const provider = new MetaCloudWhatsapp(config, fetchMock as unknown as typeof fetch)
    await expect(provider.sendText({ to: '123', body: 'oi' })).rejects.toBeInstanceOf(WhatsappError)
    expect(fetchMock).not.toHaveBeenCalled()
    const err = await provider.sendText({ to: '+5561988887777', body: 'oi' }).catch((e: unknown) => e)
    expect((err as WhatsappError).message).toMatch(/janela de 24 horas/)
  })

  it('limpa parâmetros de modelo (quebras de linha, espaços, vazio)', () => {
    expect(templateText('a\n\tb')).toBe('a b')
    expect(templateText('a      b')).toBe('a   b')
    expect(templateText('   ')).toBe('—')
  })
})
