import { Buffer } from 'node:buffer'
import { WhatsappError } from './types'

/**
 * Autenticação nas APIs da Vonage.
 * - JWT (RS256) assinado com a chave privada da aplicação Vonage: serve para a Messages API e é
 *   obrigatório na API de modelos do WhatsApp (Template Management).
 * - Basic (API key + API secret): só para a Messages API.
 * Usa Web Crypto, disponível no Node e no Cloudflare Workers.
 */
export type VonageCredentials =
  | { kind: 'jwt'; applicationId: string; privateKey: string }
  | { kind: 'basic'; apiKey: string; apiSecret: string }

const TOKEN_TTL_S = 15 * 60

const b64url = (bytes: Uint8Array | string) =>
  (typeof bytes === 'string' ? Buffer.from(bytes, 'utf8') : Buffer.from(bytes)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')

/** Aceita a chave em PEM com quebras reais ou com "\n" literal (formato comum em variáveis de ambiente). */
export function normalizePem(value: string): string {
  return value.trim().replace(/^"|"$/g, '').replace(/\\n/g, '\n').replace(/\r/g, '')
}

async function importPrivateKey(pem: string): Promise<CryptoKey> {
  const text = normalizePem(pem)
  if (/BEGIN RSA PRIVATE KEY/.test(text)) {
    throw new WhatsappError(
      'A chave privada da Vonage está no formato PKCS#1. Use o arquivo private.key gerado pela Vonage (começa com "BEGIN PRIVATE KEY").',
    )
  }
  const match = /-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/.exec(text)
  if (!match) throw new WhatsappError('VONAGE_PRIVATE_KEY não contém uma chave privada válida (BEGIN PRIVATE KEY).')
  const der = Buffer.from(match[1].replace(/\s+/g, ''), 'base64')
  try {
    return await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  } catch (e) {
    throw new WhatsappError('Não foi possível ler VONAGE_PRIVATE_KEY.', e instanceof Error ? e.message : String(e))
  }
}

/** JWT da aplicação Vonage (application_id, iat, exp, jti). */
export async function signVonageJwt(applicationId: string, privateKey: string, nowS = Math.floor(Date.now() / 1000)): Promise<string> {
  const key = await importPrivateKey(privateKey)
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = b64url(JSON.stringify({ application_id: applicationId, iat: nowS, exp: nowS + TOKEN_TTL_S, jti: crypto.randomUUID() }))
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, Buffer.from(`${header}.${payload}`, 'utf8'))
  return `${header}.${payload}.${b64url(new Uint8Array(signature))}`
}

/** Gera o cabeçalho Authorization, reaproveitando o JWT enquanto falta mais de 1 minuto para vencer. */
export class VonageAuth {
  private cached: { token: string; expiresAt: number } | null = null

  constructor(readonly credentials: VonageCredentials) {}

  get supportsJwt() {
    return this.credentials.kind === 'jwt'
  }

  async header(): Promise<string> {
    const c = this.credentials
    if (c.kind === 'basic') return `Basic ${Buffer.from(`${c.apiKey}:${c.apiSecret}`, 'utf8').toString('base64')}`
    const now = Math.floor(Date.now() / 1000)
    if (!this.cached || this.cached.expiresAt - 60 <= now) {
      this.cached = { token: await signVonageJwt(c.applicationId, c.privateKey, now), expiresAt: now + TOKEN_TTL_S }
    }
    return `Bearer ${this.cached.token}`
  }
}

type Problem = { type?: string; title?: string; detail?: string; instance?: string; invalid_parameters?: { name?: string; reason?: string }[] }

/** Lê o erro RFC 7807 da Vonage: código (fim do "type", ex.: …#1340), título e detalhe. */
export function vonageProblem(body: unknown, status: number): { code: string | null; detail: string } {
  const p = (body && typeof body === 'object' ? body : {}) as Problem
  const code = /#(\d{3,4})$/.exec(p.type ?? '')?.[1] ?? (/^\d{3,4}$/.test(p.title ?? '') ? p.title! : null)
  const params = (p.invalid_parameters ?? []).map((i) => [i.name, i.reason].filter(Boolean).join(': ')).filter(Boolean).join('; ')
  const detail = [code && `código ${code}`, p.title, p.detail, params, p.instance && `instância ${p.instance}`].filter(Boolean).join(' · ') || `HTTP ${status}`
  return { code, detail }
}
