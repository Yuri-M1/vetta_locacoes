import 'server-only'
import { templateText } from './meta-cloud'
import {
  WhatsappError,
  type WhatsappDocumentMessage,
  type WhatsappProvider,
  type WhatsappSendResult,
  type WhatsappTemplateMessage,
  type WhatsappTextMessage,
} from './types'
import { vonageProblem, type VonageAuth } from './vonage-auth'

export const VONAGE_MESSAGES_URL = 'https://api.nexmo.com/v1/messages'
export const VONAGE_SANDBOX_URL = 'https://messages-sandbox.nexmo.com/v1/messages'

export type VonageConfig = {
  auth: VonageAuth
  /** Número do WhatsApp Business na Vonage, só dígitos com DDI (ex.: 15550001234). */
  from: string
  messagesUrl: string
  /** Modelo aprovado com cabeçalho de documento para o contrato. Vazio = arquivo com legenda. */
  templateName: string | null
  templateLanguage: string
}

const TIMEOUT_MS = 30_000

/**
 * WhatsApp Business pela Messages API da Vonage (POST /v1/messages, resposta 202 com message_uuid).
 * Modelos vão como mensagem "custom" no formato do WhatsApp; documentos vão por link temporário
 * (a Vonage baixa o arquivo do endereço informado).
 */
export class VonageWhatsapp implements WhatsappProvider {
  readonly id = 'vonage'
  readonly label = 'WhatsApp Business (Vonage)'
  readonly usesTemplate: boolean
  readonly needsFileUrl = true

  constructor(private readonly config: VonageConfig, private readonly fetchImpl: typeof fetch = fetch) {
    this.usesTemplate = Boolean(config.templateName)
  }

  private async post(to: string, message: Record<string, unknown>): Promise<WhatsappSendResult> {
    let res: Response
    try {
      res = await this.fetchImpl(this.config.messagesUrl, {
        method: 'POST',
        headers: { Authorization: await this.config.auth.header(), 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ channel: 'whatsapp', from: this.config.from, to, ...message }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      })
    } catch (e) {
      if (e instanceof WhatsappError) throw e
      throw new WhatsappError('Não foi possível conectar à Vonage. Tente novamente em instantes.', e instanceof Error ? e.message : String(e))
    }
    const body = (await res.json().catch(() => ({}))) as { message_uuid?: string }
    if (!res.ok) {
      const p = vonageProblem(body, res.status)
      throw new WhatsappError(friendlyMessage(p.code, res.status, this.config.auth.supportsJwt), p.detail)
    }
    if (!body.message_uuid) throw new WhatsappError('A Vonage não retornou a identificação da mensagem.')
    return { messageId: body.message_uuid }
  }

  private template(name: string, language: string, components: Record<string, unknown>[]) {
    return {
      message_type: 'custom',
      custom: { type: 'template', template: { name, language: { policy: 'deterministic', code: language }, ...(components.length ? { components } : {}) } },
    }
  }

  async sendTemplate(m: WhatsappTemplateMessage): Promise<WhatsappSendResult> {
    const to = recipient(m.to)
    return this.post(to, this.template(m.name, m.language, bodyComponents(m.params)))
  }

  async sendText(m: WhatsappTextMessage): Promise<WhatsappSendResult> {
    const to = recipient(m.to)
    const text = m.body.trim()
    if (!text) throw new WhatsappError('A mensagem está vazia.')
    return this.post(to, { message_type: 'text', text: text.slice(0, 4096) })
  }

  async sendDocument(m: WhatsappDocumentMessage): Promise<WhatsappSendResult> {
    const to = recipient(m.to)
    if (!m.fileUrl) throw new WhatsappError('O envio de documentos pela Vonage precisa de um link temporário do arquivo.')
    if (this.config.templateName) {
      return this.post(
        to,
        this.template(this.config.templateName, this.config.templateLanguage, [
          { type: 'header', parameters: [{ type: 'document', document: { link: m.fileUrl, filename: m.fileName } }] },
          ...bodyComponents(m.templateParams),
        ]),
      )
    }
    return this.post(to, { message_type: 'file', file: { url: m.fileUrl, name: m.fileName, caption: m.caption.slice(0, 3000) } })
  }
}

function bodyComponents(params: string[]) {
  return params.length ? [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text: templateText(text) })) }] : []
}

function friendlyMessage(code: string | null, status: number, jwt: boolean): string {
  switch (code) {
    case '1340':
      return 'Fora da janela de 24 horas: só um modelo aprovado pode iniciar a conversa com o motorista.'
    case '1022':
      return 'O modelo não existe na conta do WhatsApp com este nome e idioma, ainda não foi aprovado ou os parâmetros não conferem. Confira em Mensagens > Modelos.'
    case '1300':
      return 'O número do motorista não pode receber mensagens no WhatsApp.'
    case '1370':
      return 'O acesso da Vonage ao WhatsApp expirou. Confira a conta do WhatsApp Business na Vonage.'
    case '1380':
    case '1381':
    case '1382':
      return 'A Vonage não conseguiu usar o arquivo (link, tamanho ou tipo).'
    case '1461':
      return 'A Meta limitou o envio de mensagens de marketing para este destinatário.'
    case '1000':
      return 'Limite de envios da Vonage atingido. Tente novamente mais tarde.'
  }
  if ((status === 401 || status === 403) && !jwt) {
    return 'A Vonage recusou o envio com API key e secret. Número de WhatsApp vinculado a uma aplicação exige o JWT da aplicação: configure VONAGE_APPLICATION_ID e VONAGE_PRIVATE_KEY.'
  }
  if (status === 401 || status === 403) return 'A Vonage recusou as credenciais. Confira VONAGE_APPLICATION_ID e VONAGE_PRIVATE_KEY (a chave precisa ser a do par gerado por último na aplicação).'
  if (status === 402) return 'Saldo insuficiente na conta da Vonage.'
  if (status === 429) return 'Limite de envios da Vonage atingido. Tente novamente mais tarde.'
  return status >= 500 ? 'A Vonage está indisponível no momento. Tente novamente.' : 'A Vonage recusou o envio.'
}

/** Número só com dígitos e DDI (formato E.164 sem "+", como a Vonage espera). */
function recipient(value: string): string {
  const to = value.replace(/\D/g, '')
  if (to.length < 10 || to.length > 15) throw new WhatsappError('Número de WhatsApp do motorista inválido.')
  return to
}
