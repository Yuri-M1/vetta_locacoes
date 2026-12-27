// Funções puras/testáveis da integração transacional. O chamador é exclusivo do servidor.
import { Buffer } from 'node:buffer'

export const TRIAL_MANUAL_BUCKET = 'trial-materials'
export const TRIAL_MANUAL_PATH = 'v1/Manual_do_Pequeno_Locador_Roda_Trampo.pdf'
export const TRIAL_MANUAL_SHA256 = '7fd42622a5f1a162f8f28cf6d14f4c34a4367f371c9d35ee07cdc0465d19695d'

export type ManualEmailConfig = { apiKey: string; from: string }
export type ManualEmailResult = { ok: true; id: string } | { ok: false; code: string; retry: boolean }

export function manualEmailPayload(from: string, recipient: string, pdf: Uint8Array) {
  return {
    from,
    to: [recipient],
    reply_to: 'vettaglobal@gmail.com',
    subject: 'Seu Manual do Pequeno Locador chegou! | Roda Trampo',
    text: 'Bem-vindo à Roda Trampo! Seu teste gratuito está ativo. Como prometido, o Manual do Pequeno Locador segue em anexo, sem custo adicional. Aprenda a planejar a locação de veículos, calcular rentabilidade e payback, organizar contratos e avaliar formas de ampliar a frota. Acesse a plataforma: https://rodatrampo.com/login. Dúvidas? Responda a este e-mail ou fale com o suporte: https://wa.me/5561996366666. Seu negócio de locação, sob controle. Roda Trampo | Vetta Locações.',
    html: '<div style="font-family:Arial,sans-serif;background:#f1f3f5;padding:24px"><div style="max-width:580px;margin:auto;background:#fff;border-radius:12px;overflow:hidden"><div style="background:#101319;padding:22px;color:#F7B92B;font-size:22px;font-weight:bold">RODA TRAMPO</div><div style="padding:26px;color:#101319"><h1 style="font-size:25px;margin-top:0">Seu manual chegou!</h1><p>Bem-vindo à Roda Trampo! Seu teste gratuito está ativo.</p><p>Como prometido, o <strong>Manual do Pequeno Locador</strong> segue em anexo, sem custo adicional.</p><p>Aprenda a planejar a locação de veículos, calcular rentabilidade e payback, organizar contratos e avaliar formas de ampliar a frota.</p><p style="margin:26px 0"><a style="background:#F7B92B;color:#101319;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold" href="https://rodatrampo.com/login">Acessar minha conta</a></p><p>Dúvidas? Responda a este e-mail ou <a href="https://wa.me/5561996366666">fale com nosso suporte pelo WhatsApp</a>.</p></div><div style="background:#101319;color:#fff;padding:20px;font-size:13px">Seu negócio de locação, sob controle.<br>Roda Trampo · Vetta Locações</div></div></div>',
    attachments: [{ filename: 'Manual_do_Pequeno_Locador_Roda_Trampo.pdf', content: Buffer.from(pdf).toString('base64') }],
  }
}

export async function sendManualEmail(config: ManualEmailConfig, tenantId: string, recipient: string, pdf: Uint8Array, request: typeof fetch = fetch): Promise<ManualEmailResult> {
  try {
    const response = await request('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `trial-manual-v1/${tenantId}`,
      },
      body: JSON.stringify(manualEmailPayload(config.from, recipient, pdf)),
      signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) {
      const retry = response.status === 408 || response.status === 409 || response.status === 429 || response.status >= 500
      return { ok: false, code: `resend_http_${response.status}`, retry }
    }
    const data: unknown = await response.json()
    if (typeof data !== 'object' || data === null || !('id' in data) || typeof data.id !== 'string' || !data.id) {
      return { ok: false, code: 'resend_response_unknown', retry: true }
    }
    return { ok: true, id: data.id }
  } catch {
    // Sem corpo de resposta nem dados pessoais nos logs; o resultado pode ser incerto.
    return { ok: false, code: 'resend_network', retry: true }
  }
}
