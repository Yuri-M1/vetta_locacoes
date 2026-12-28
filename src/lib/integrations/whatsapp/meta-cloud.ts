import 'server-only'
import { whatsappNumber } from './phone'
import {
  WhatsappError,
  type WhatsappDocumentMessage,
  type WhatsappProvider,
  type WhatsappSendResult,
  type WhatsappTemplateMessage,
  type WhatsappTextMessage,
} from './types'

export type MetaCloudConfig = {
  accessToken: string
  phoneNumberId: string
  apiVersion: string
  /** Nome do modelo aprovado no WhatsApp Manager (cabeçalho do tipo documento). Vazio = documento com legenda. */
  templateName: string | null
  templateLanguage: string
}

type GraphError = { error?: { message?: string; code?: number; error_subcode?: number; error_data?: { details?: string } } }

const TIMEOUT_MS = 30_000

/**
 * WhatsApp Business Cloud API (Meta).
 * 1) POST /{phone-number-id}/media — envia o PDF e recebe o id da mídia;
 * 2) POST /{phone-number-id}/messages — envia o documento, por modelo aprovado (WHATSAPP_CONTRACT_TEMPLATE)
 *    ou como documento com legenda (só entregue se o motorista falou com a empresa nas últimas 24 horas).
 */
export class MetaCloudWhatsapp implements WhatsappProvider {
  readonly id = 'meta_cloud'
  readonly label = 'WhatsApp Business Cloud API (Meta)'
  readonly usesTemplate: boolean
  readonly needsFileUrl = false

  constructor(private readonly config: MetaCloudConfig, private readonly fetchImpl: typeof fetch = fetch) {
    this.usesTemplate = Boolean(config.templateName)
  }

  private url(path: string) {
    return `https://graph.facebook.com/${this.config.apiVersion}/${this.config.phoneNumberId}/${path}`
  }

  private async call<T>(path: string, init: RequestInit): Promise<T> {
    let res: Response
    try {
      res = await this.fetchImpl(this.url(path), {
        ...init,
        headers: { Authorization: `Bearer ${this.config.accessToken}`, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      })
    } catch (e) {
      throw new WhatsappError('Não foi possível conectar ao WhatsApp. Tente novamente em instantes.', e instanceof Error ? e.message : String(e))
    }
    const body = (await res.json().catch(() => ({}))) as T & GraphError
    if (!res.ok || body.error) {
      const err = body.error
      const detail = [err?.code && `código ${err.code}`, err?.message, err?.error_data?.details].filter(Boolean).join(' · ') || `HTTP ${res.status}`
      throw new WhatsappError(friendlyMessage(err?.code, res.status), detail)
    }
    return body
  }

  /** POST /messages com o corpo já montado; devolve o id (wamid) da mensagem. */
  private async postMessage(payload: Record<string, unknown>): Promise<WhatsappSendResult> {
    const sent = await this.call<{ messages?: { id?: string }[] }>('messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }),
    })
    const messageId = sent.messages?.[0]?.id
    if (!messageId) throw new WhatsappError('O WhatsApp não retornou a identificação da mensagem.')
    return { messageId }
  }

  async sendTemplate(m: WhatsappTemplateMessage): Promise<WhatsappSendResult> {
    const to = whatsappNumber(m.to)
    return this.postMessage({
      to,
      type: 'template',
      template: {
        name: m.name,
        language: { code: m.language },
        ...(m.params.length || m.urlButtonParam
          ? {
              components: [
                ...(m.params.length ? [{ type: 'body', parameters: m.params.map((text) => ({ type: 'text', text: templateText(text) })) }] : []),
                ...(m.urlButtonParam ? [{ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: m.urlButtonParam }] }] : []),
              ],
            }
          : {}),
      },
    })
  }

  async sendText(m: WhatsappTextMessage): Promise<WhatsappSendResult> {
    const to = whatsappNumber(m.to)
    const body = m.body.trim()
    if (!body) throw new WhatsappError('A mensagem está vazia.')
    return this.postMessage({ to, type: 'text', text: { preview_url: false, body } })
  }

  async sendDocument(m: WhatsappDocumentMessage): Promise<WhatsappSendResult> {
    const to = whatsappNumber(m.to)

    const form = new FormData()
    form.append('messaging_product', 'whatsapp')
    form.append('type', 'application/pdf')
    form.append('file', new Blob([new Uint8Array(m.file)], { type: 'application/pdf' }), m.fileName)
    const media = await this.call<{ id?: string }>('media', { method: 'POST', body: form })
    if (!media.id) throw new WhatsappError('O WhatsApp não confirmou o recebimento do arquivo.')

    if (this.config.templateName) {
      return this.postMessage({
        to,
        type: 'template',
        template: {
          name: this.config.templateName,
          language: { code: this.config.templateLanguage },
          components: [
            { type: 'header', parameters: [{ type: 'document', document: { id: media.id, filename: m.fileName } }] },
            ...(m.templateParams.length
              ? [{ type: 'body', parameters: m.templateParams.map((text) => ({ type: 'text', text: templateText(text) })) }]
              : []),
          ],
        },
      })
    }
    return this.postMessage({ to, type: 'document', document: { id: media.id, filename: m.fileName, caption: m.caption } })
  }
}

function friendlyMessage(code: number | undefined, status: number): string {
  switch (code) {
    case 190:
      return 'Token do WhatsApp inválido ou expirado. Atualize WHATSAPP_ACCESS_TOKEN.'
    case 131047:
      return 'Fora da janela de 24 horas: só um modelo aprovado pode iniciar a conversa com o motorista.'
    case 131026:
      return 'O número do motorista não pode receber mensagens no WhatsApp.'
    case 132001:
      return 'O modelo não existe na conta do WhatsApp com este nome e idioma, ou ainda não foi aprovado pela Meta. Confira em Mensagens > Modelos.'
    case 132000:
    case 132005:
    case 132007:
    case 132012:
      return 'O modelo de mensagem não existe, não foi aprovado ou os parâmetros não conferem.'
    case 131056:
    case 130429:
      return 'Limite de envios do WhatsApp atingido. Tente novamente mais tarde.'
    case 131049:
      return 'A Meta não entregou esta mensagem de marketing para preservar a experiência do destinatário.'
    case 131050:
      return 'O motorista optou por não receber mensagens de marketing desta empresa.'
    case 133010:
      return 'O número da empresa ainda não está registrado na Cloud API.'
    default:
      return status >= 500 ? 'O WhatsApp está indisponível no momento. Tente novamente.' : 'O WhatsApp recusou o envio.'
  }
}


/**
 * A Meta recusa parâmetros de modelo com quebra de linha, tabulação ou mais de 4 espaços seguidos (erro 132018)
 * e exige texto não vazio.
 */
export function templateText(value: string): string {
  const clean = value.replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim()
  return clean || '—'
}
