/**
 * Contrato da camada de envio por WhatsApp. Cada provedor oficial (Meta Cloud API, BSPs parceiros)
 * implementa esta interface; o restante da aplicação não conhece detalhes do provedor.
 */

export type WhatsappDocumentMessage = {
  /** Destinatário em E.164 (ex.: +5511987654321). */
  to: string
  file: Uint8Array
  fileName: string
  /** Texto enviado junto com o documento (mensagem personalizada e instruções). */
  caption: string
  /** Parâmetros do corpo do modelo aprovado ({{1}}, {{2}}...), quando o envio usa modelo. */
  templateParams: string[]
}

export type WhatsappSendResult = { messageId: string }

/** Mensagem por modelo aprovado no WhatsApp Manager (pode iniciar conversa a qualquer momento). */
export type WhatsappTemplateMessage = {
  to: string
  name: string
  language: string
  /** Valores do corpo, na ordem {{1}}, {{2}}... */
  params: string[]
}

/** Texto livre: só é entregue dentro da janela de 24 horas após a última mensagem do motorista. */
export type WhatsappTextMessage = { to: string; body: string }

export class WhatsappError extends Error {
  constructor(message: string, readonly detail?: string) {
    super(message)
    this.name = 'WhatsappError'
  }
}

export interface WhatsappProvider {
  /** Identificador gravado no histórico (ex.: meta_cloud). */
  readonly id: string
  readonly label: string
  /** true quando o envio usa modelo aprovado (pode iniciar conversa a qualquer momento). */
  readonly usesTemplate: boolean
  sendDocument(message: WhatsappDocumentMessage): Promise<WhatsappSendResult>
  sendTemplate(message: WhatsappTemplateMessage): Promise<WhatsappSendResult>
  sendText(message: WhatsappTextMessage): Promise<WhatsappSendResult>
}

export type WhatsappStatus =
  | { configured: true; provider: string; label: string; usesTemplate: boolean }
  | { configured: false; provider: string | null; missing: string[] }
