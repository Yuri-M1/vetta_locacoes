import { Buffer } from 'node:buffer'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { WebhookEvents, WebhookStatus } from './webhook'

/**
 * Webhook da Messages API da Vonage: validação do JWT e leitura do conteúdo.
 * A Vonage assina cada chamada com um JWT HS256 (cabeçalho Authorization: Bearer) usando a
 * "signature secret" da conta; o claim payload_hash é o SHA-256 (hex) do corpo bruto.
 * Sem dependência do Next nem do banco, para ser testado isoladamente.
 */

const fromB64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')

function parseJson(bytes: Buffer): Record<string, unknown> | null {
  try {
    const v = JSON.parse(bytes.toString('utf8'))
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

/** Confere assinatura HS256, payload_hash do corpo e, se houver, o vencimento (exp). */
export function verifyVonageSignature(rawBody: string, authorization: string | null | undefined, secret: string, nowS = Math.floor(Date.now() / 1000)): boolean {
  if (!authorization || !secret) return false
  const match = /^Bearer\s+([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(authorization.trim())
  if (!match) return false
  const [, h, p, s] = match
  const header = parseJson(fromB64url(h))
  if (!header || header.alg !== 'HS256') return false
  const expected = createHmac('sha256', secret).update(`${h}.${p}`).digest()
  const received = fromB64url(s)
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return false
  const claims = parseJson(fromB64url(p))
  if (!claims) return false
  if (typeof claims.exp === 'number' && claims.exp < nowS - 300) return false
  const hash = createHash('sha256').update(rawBody, 'utf8').digest('hex')
  return typeof claims.payload_hash === 'string' && claims.payload_hash.toLowerCase() === hash
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const digits = (v: unknown) => str(v).replace(/\D/g, '')

function iso(value: unknown): string {
  const d = new Date(str(value))
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
}

const STATUS_MAP: Record<string, WebhookStatus['status']> = {
  submitted: 'sent',
  delivered: 'delivered',
  read: 'read',
  rejected: 'failed',
  undeliverable: 'failed',
}

/** Rótulo para mensagens sem texto: a mídia não é baixada nem guardada (LGPD: mínimo necessário). */
const MEDIA_LABELS: Record<string, string> = {
  image: '[imagem]',
  video: '[vídeo]',
  audio: '[áudio]',
  file: '[documento]',
  sticker: '[figurinha]',
  location: '[localização]',
  contacts: '[contato]',
  order: '[pedido]',
  unsupported: '[mensagem não suportada]',
}

function inboundText(m: Obj): string {
  const type = str(m.message_type)
  switch (type) {
    case 'text':
      return str(m.text)
    case 'reply': {
      const r = obj(m.reply)
      return str(r.title) || str(r.description) || str(r.id) || '[resposta interativa]'
    }
    case 'button': {
      const b = obj(m.button)
      return str(b.text) || str(b.payload) || '[botão]'
    }
    case 'reaction': {
      const r = obj(m.reaction)
      return r.action === 'unreact' || !str(r.emoji) ? '[reação removida]' : `[reação: ${str(r.emoji)}]`
    }
    default: {
      const label = MEDIA_LABELS[type] ?? '[mensagem sem texto]'
      const caption = str(obj(m[type]).caption).trim()
      return caption ? `${label} ${caption}` : label
    }
  }
}

function statusError(m: Obj): string | null {
  const e = obj(m.error)
  if (!Object.keys(e).length) return null
  const code = /#(\d{3,4})$/.exec(str(e.type))?.[1]
  return [code && `código ${code}`, str(e.title), str(e.detail)].filter(Boolean).join(' · ') || null
}

/**
 * Extrai status de entrega ou mensagem recebida (a Vonage manda um evento por chamada).
 * `number` (opcional) ignora eventos de outros números da mesma conta.
 */
export function parseVonageWebhook(payload: unknown, number?: string | null): WebhookEvents {
  const out: WebhookEvents = { statuses: [], inbound: [] }
  const m = obj(payload)
  if (str(m.channel) !== 'whatsapp') return out
  const providerId = str(m.message_uuid)
  if (!providerId) return out

  const rawStatus = str(m.status)
  if (rawStatus) {
    const status = STATUS_MAP[rawStatus]
    if (!status || (number && digits(m.from) !== number)) return out
    out.statuses.push({ providerId, status, at: iso(m.timestamp), error: status === 'failed' ? statusError(m) : null })
    return out
  }

  const from = digits(m.from)
  if (!str(m.message_type) || from.length < 8 || (number && digits(m.to) !== number)) return out
  out.inbound.push({ providerId, from, body: inboundText(m).slice(0, 4096), at: iso(m.timestamp) })
  return out
}
