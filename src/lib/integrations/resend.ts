import 'server-only'

/**
 * Envio de e-mails transacionais pelo Resend (API HTTP). Somente servidor: RESEND_API_KEY
 * nunca vai para o navegador. Sem chave não há envio — nada é simulado.
 */

export const RESEND_API_URL = 'https://api.resend.com/emails'
const DEFAULT_FROM = 'Rodatrampo <nao-responda@rodatrampo.com>'
const TIMEOUT_MS = 15_000

export type EmailMessage = {
  to: string[]
  subject: string
  html: string
  text: string
  /** Mesma chave = mesmo e-mail (o Resend descarta repetições por 24 h). */
  idempotencyKey?: string
  replyTo?: string | null
  tags?: Record<string, string>
}

export type SendResult = { ok: true; id: string } | { ok: false; error: string; retryable: boolean }

const env = (name: string) => process.env[name]?.trim() || ''

export function resendConfigured(): boolean {
  return env('RESEND_API_KEY').startsWith('re_')
}

export function emailFrom(): string {
  return env('EMAIL_FROM') || DEFAULT_FROM
}

/** Tag do Resend: só letras, números, _ e -. */
const tagValue = (v: string) => v.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 256)

export async function sendEmail(message: EmailMessage, fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  const key = env('RESEND_API_KEY')
  if (!key.startsWith('re_')) return { ok: false, error: 'Envio de e-mails não configurado (RESEND_API_KEY).', retryable: false }
  if (message.to.length === 0) return { ok: false, error: 'Sem destinatários.', retryable: false }

  let res: Response
  try {
    res = await fetchImpl(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'User-Agent': 'Rodatrampo/1.0',
        ...(message.idempotencyKey ? { 'Idempotency-Key': message.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: emailFrom(),
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        ...(message.tags ? { tags: Object.entries(message.tags).map(([name, value]) => ({ name: tagValue(name), value: tagValue(value) })) } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch {
    return { ok: false, error: 'Resend indisponível no momento.', retryable: true }
  }
  const json = (await res.json().catch(() => null)) as { id?: string; message?: string; name?: string } | null
  if (res.ok && json?.id) return { ok: true, id: json.id }
  return { ok: false, error: resendProblem(res.status, json), retryable: res.status === 429 || res.status >= 500 }
}

export function resendProblem(status: number, json: { message?: string; name?: string } | null): string {
  if (status === 401 || status === 403) {
    // 403 também é o erro de domínio não verificado: a mensagem do Resend diz qual é.
    return json?.message ? `Resend recusou (${status}): ${json.message.slice(0, 200)}` : 'Chave do Resend inválida ou sem permissão.'
  }
  return json?.message ? json.message.slice(0, 300) : `Resend respondeu ${status}.`
}
