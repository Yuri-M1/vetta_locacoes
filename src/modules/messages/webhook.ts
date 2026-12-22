import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Webhook da WhatsApp Business Cloud API (Meta): validação da assinatura e leitura do conteúdo.
 * Sem dependência do Next nem do banco, para ser testado isoladamente.
 */

/** Confere X-Hub-Signature-256 ("sha256=<hex>") com HMAC-SHA256 do corpo bruto e o App Secret. */
export function verifyMetaSignature(rawBody: string | Uint8Array, header: string | null | undefined, appSecret: string): boolean {
  if (!header || !appSecret) return false
  const match = /^sha256=([0-9a-f]{64})$/i.exec(header.trim())
  if (!match) return false
  const expected = createHmac('sha256', appSecret).update(rawBody).digest()
  const received = Buffer.from(match[1], 'hex')
  return received.length === expected.length && timingSafeEqual(received, expected)
}

export type WebhookStatus = {
  providerId: string
  status: 'sent' | 'delivered' | 'read' | 'failed'
  at: string
  error: string | null
}

export type WebhookInbound = {
  providerId: string
  /** Número do remetente, só dígitos com DDI (wa_id). */
  from: string
  body: string
  at: string
}

export type WebhookEvents = { statuses: WebhookStatus[]; inbound: WebhookInbound[] }

const STATUSES = new Set(['sent', 'delivered', 'read', 'failed'])

/** Rótulo para mensagens sem texto: a mídia não é baixada nem guardada (LGPD: mínimo necessário). */
const MEDIA_LABELS: Record<string, string> = {
  image: '[imagem]',
  video: '[vídeo]',
  audio: '[áudio]',
  voice: '[áudio]',
  document: '[documento]',
  sticker: '[figurinha]',
  location: '[localização]',
  contacts: '[contato]',
  order: '[pedido]',
  unsupported: '[mensagem não suportada]',
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')

/** Timestamp Unix (segundos, em texto) → ISO; inválido = agora. */
function isoFromUnix(value: unknown): string {
  const n = Number(str(value))
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : new Date().toISOString()
}

function inboundText(m: Obj): string {
  const type = str(m.type)
  switch (type) {
    case 'text':
      return str(obj(m.text).body)
    case 'button':
      return str(obj(m.button).text) || str(obj(m.button).payload)
    case 'interactive': {
      const i = obj(m.interactive)
      return str(obj(i.button_reply).title) || str(obj(i.list_reply).title) || '[resposta interativa]'
    }
    case 'reaction': {
      const emoji = str(obj(m.reaction).emoji)
      return emoji ? `[reação: ${emoji}]` : '[reação removida]'
    }
    default: {
      const label = MEDIA_LABELS[type] ?? '[mensagem sem texto]'
      const caption = str(obj(m[type]).caption).trim()
      return caption ? `${label} ${caption}` : label
    }
  }
}

function statusError(s: Obj): string | null {
  const e = obj(arr(s.errors)[0])
  if (!Object.keys(e).length) return null
  const detail = str(obj(e.error_data).details)
  return [e.code && `código ${str(e.code)}`, str(e.title) || str(e.message), detail].filter(Boolean).join(' · ') || null
}

/**
 * Extrai status e mensagens recebidas do corpo do webhook.
 * `phoneNumberId` (opcional) ignora eventos de outros números da mesma conta do WhatsApp Business.
 */
export function parseWebhook(payload: unknown, phoneNumberId?: string | null): WebhookEvents {
  const out: WebhookEvents = { statuses: [], inbound: [] }
  const root = obj(payload)
  if (root.object !== 'whatsapp_business_account') return out
  for (const entry of arr(root.entry)) {
    for (const change of arr(obj(entry).changes)) {
      const c = obj(change)
      if (c.field !== 'messages') continue
      const value = obj(c.value)
      if (phoneNumberId && str(obj(value.metadata).phone_number_id) !== phoneNumberId) continue

      for (const raw of arr(value.statuses)) {
        const s = obj(raw)
        const status = str(s.status)
        const providerId = str(s.id)
        if (!providerId || !STATUSES.has(status)) continue
        out.statuses.push({
          providerId,
          status: status as WebhookStatus['status'],
          at: isoFromUnix(s.timestamp),
          error: status === 'failed' ? statusError(s) : null,
        })
      }

      for (const raw of arr(value.messages)) {
        const m = obj(raw)
        const providerId = str(m.id)
        const from = str(m.from).replace(/\D/g, '')
        if (!providerId || from.length < 8 || m.type === 'system') continue
        out.inbound.push({ providerId, from, body: inboundText(m).slice(0, 4096), at: isoFromUnix(m.timestamp) })
      }
    }
  }
  return out
}
