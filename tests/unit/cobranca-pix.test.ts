import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import {
  buildTemplateComponents, isPixButtonUrl, PIX_BUTTON_TEXT, pixButtonUrl, readTemplateComponents,
} from '@/lib/integrations/whatsapp/template-components'
import { MetaCloudWhatsapp } from '@/lib/integrations/whatsapp/meta-cloud'
import { VonageWhatsapp } from '@/lib/integrations/whatsapp/vonage'
import { VonageAuth } from '@/lib/integrations/whatsapp/vonage-auth'
import { VonageTemplates } from '@/lib/integrations/whatsapp/vonage-templates'
import { metaTemplateProblem } from '@/modules/messages/meta-check'
import { sendMomentText } from '@/modules/messages/automation'
import { MESSAGE_VARIABLES, PIX_VARIABLE, previewMessage, usesPixButton } from '@/modules/messages/variables'
import { automationSchema, messageTemplateSchema } from '@/schemas/messages'

const BASE = 'https://rodatrampo.com'

/** CRC16-CCITT (0x1021, início 0xFFFF) do BR Code, mesma conta de private.pix_crc16. */
function crc16(payload: string): string {
  let crc = 0xffff
  for (const byte of Buffer.from(payload, 'utf8')) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

describe('Pix copia e cola: botão do modelo', () => {
  it('monta o corpo com exemplos e o botão de link para /pix/{{1}}', () => {
    expect(buildTemplateComponents({ body: 'Olá, {{1}}! Fim.', examples: ['Ana'] }, BASE))
      .toEqual([{ type: 'BODY', text: 'Olá, {{1}}! Fim.', example: { body_text: [['Ana']] } }])
    const [, buttons] = buildTemplateComponents({ body: 'Pague: {{1}}. Fim.', examples: ['000201'], pixButton: true }, BASE)
    expect(buttons).toEqual({
      type: 'BUTTONS',
      buttons: [{ type: 'URL', text: PIX_BUTTON_TEXT, url: `${BASE}/pix/{{1}}`, example: [`${BASE}/pix/3f2504e0-4f89-41d3-9a0c-0305e82c3301`] }],
    })
    expect(pixButtonUrl('https://exemplo.com')).toBe('https://exemplo.com/pix/{{1}}')
    expect(isPixButtonUrl('https://rodatrampo.com/pix/{{ 1 }}')).toBe(true)
    expect(isPixButtonUrl('https://rodatrampo.com/pagar/{{1}}')).toBe(false)
    expect(isPixButtonUrl('http://rodatrampo.com/pix/{{1}}')).toBe(false)
  })

  it('lê o botão do Pix do modelo da conta e recusa outros botões com variável', () => {
    const pix = { type: 'URL', text: PIX_BUTTON_TEXT, url: `${BASE}/pix/{{1}}` }
    expect(readTemplateComponents([{ type: 'BODY', text: 'x' }, { type: 'BUTTONS', buttons: [pix] }]))
      .toEqual({ body: 'x', headerFormat: null, pixButton: true, needsExtraParams: false })
    // Botão de resposta rápida antes do Pix: o envio preenche o índice 0, então não serve.
    expect(readTemplateComponents([{ type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY' }, pix] }]).pixButton).toBe(false)
    expect(readTemplateComponents([{ type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://x.com/a/{{1}}' }] }]))
      .toMatchObject({ pixButton: false, needsExtraParams: true })
    expect(readTemplateComponents([{ type: 'BUTTONS', buttons: [pix, pix] }])).toMatchObject({ pixButton: false, needsExtraParams: true })
    expect(readTemplateComponents([{ type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://x.com/fixo' }] }]))
      .toMatchObject({ pixButton: false, needsExtraParams: false })
  })

  it('confere o botão do Pix entre o sistema e a Meta', () => {
    const meta = { status: 'APPROVED', body: 'Pague: {{1}}. Fim.', headerFormat: null, needsExtraParams: false, pixButton: false, rejectedReason: null }
    expect(metaTemplateProblem('Pague: {{1}}. Fim.', meta, true)).toMatch(/não tem o botão “Copiar código Pix”/)
    expect(metaTemplateProblem('Pague: {{1}}. Fim.', { ...meta, pixButton: true }, false)).toMatch(/não usa o campo Pix/)
    expect(metaTemplateProblem('Pague: {{1}}. Fim.', { ...meta, pixButton: true }, true)).toBeNull()
  })
})

describe('Pix copia e cola: envio', () => {
  it('Cloud API e Vonage preenchem o botão de índice 0 com o id da mensagem', async () => {
    const meta = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] })))
    await new MetaCloudWhatsapp({ accessToken: 't', phoneNumberId: '1', apiVersion: 'v23.0', templateName: null, templateLanguage: 'pt_BR' }, meta as unknown as typeof fetch)
      .sendTemplate({ to: '5561988887777', name: 'm', language: 'pt_BR', params: ['Ana'], urlButtonParam: 'abc-123' })
    expect(JSON.parse(meta.mock.calls[0][1].body).template.components).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: 'Ana' }] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: 'abc-123' }] },
    ])

    const vonage = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ message_uuid: 'u1' }), { status: 202 }))
    const auth = new VonageAuth({ kind: 'basic', apiKey: 'k', apiSecret: 's' })
    await new VonageWhatsapp({ auth, from: '15550001234', messagesUrl: 'https://api.nexmo.com/v1/messages', templateName: null, templateLanguage: 'pt_BR' }, vonage)
      .sendTemplate({ to: '5561988887777', name: 'm', language: 'pt_BR', params: ['Ana'], urlButtonParam: 'abc-123' })
    expect(JSON.parse(String(vonage.mock.calls[0][1]?.body)).custom.template.components).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: 'Ana' }] },
      { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: 'abc-123' }] },
    ])
  })

  it('altera o modelo na Vonage com PUT e o botão do Pix', async () => {
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' },
    })
    const f = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ id: '77' })))
    const store = new VonageTemplates({ auth: new VonageAuth({ kind: 'jwt', applicationId: 'app', privateKey }), wabaId: '999' }, f)
    await store.update('77', { name: 'lembrete', language: 'pt_BR', category: 'UTILITY', body: 'Pague: {{1}}. Fim.', examples: ['000201'], pixButton: true })
    const [url, init] = f.mock.calls[0]
    expect(String(url)).toMatch(/\/wabas\/999\/templates\/77$/)
    expect(init?.method).toBe('PUT')
    const sent = JSON.parse(String(init?.body))
    expect(sent.components[1].buttons[0]).toMatchObject({ type: 'URL', text: PIX_BUTTON_TEXT })
  })
})

describe('Pix copia e cola: variáveis e cobrança automática', () => {
  it('o exemplo do Pix é um BR Code válido (CRC confere)', () => {
    const code = MESSAGE_VARIABLES[PIX_VARIABLE].example
    expect(code.startsWith('000201')).toBe(true)
    expect(crc16(code.slice(0, -4))).toBe(code.slice(-4))
    // Exemplo do manual do BR Code (Banco Central).
    expect(crc16('00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304')).toBe('1D3D')
  })

  it('reconhece modelo com Pix e mostra a prévia com o valor atualizado', () => {
    const vars = ['motorista.primeiro_nome', 'parcela.numero', 'parcela.valor', 'parcela.vencimento', 'parcela.valor_atualizado', PIX_VARIABLE]
    expect(usesPixButton(vars)).toBe(true)
    expect(usesPixButton(['motorista.primeiro_nome'])).toBe(false)
    const preview = previewMessage('Olá {{1}}, parcela {{2}} de {{3}} venceu em {{4}}; atualizada {{5}}. Pix: {{6}}. Obrigado.', vars)
    expect(preview).not.toMatch(/\{\{\d\}\}/)
    expect(preview).toContain(MESSAGE_VARIABLES['parcela.valor_atualizado'].example)
  })

  it('valida a configuração da cobrança e a regra da Meta de variável no início/fim', () => {
    expect(automationSchema.safeParse({ template_id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', hours_after: '10', active: true }).data?.hours_after).toBe(10)
    expect(automationSchema.safeParse({ template_id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', hours_after: '721', active: true }).success).toBe(false)
    expect(automationSchema.safeParse({ template_id: 'x', hours_after: 1, active: false }).success).toBe(false)
    const base = { label: 'Cobrança', meta_name: 'cobranca', language: 'pt_BR', category: 'utilidade', active: true }
    expect(messageTemplateSchema.safeParse({ ...base, body: 'Pix: {{1}}', variables: [PIX_VARIABLE] }).success).toBe(false)
    expect(messageTemplateSchema.safeParse({ ...base, body: 'Pix: {{1}}. Obrigado.', variables: [PIX_VARIABLE] }).success).toBe(true)
  })

  it('descreve quando a cobrança sai', () => {
    expect(sendMomentText(10)).toBe('às 10h do dia seguinte ao vencimento')
    expect(sendMomentText(0)).toBe('às 00h do dia seguinte ao vencimento')
    expect(sendMomentText(30)).toBe('às 06h do 2º dia depois do vencimento')
  })
})
