import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendManualEmail, TRIAL_MANUAL_BUCKET, TRIAL_MANUAL_PATH, TRIAL_MANUAL_SHA256, type ManualEmailConfig } from '@/lib/integrations/trial-manual-email'

function config(): ManualEmailConfig | null {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.TRIAL_MANUAL_FROM?.trim()
  return apiKey && from ? { apiKey, from } : null
}

export function trialManualConfigured(): boolean {
  return config() !== null
}

type Claim = { tenant_id: string; recipient: string; claim_token: string }

/** Chamado somente após a criação do usuário administrador ou pelo agendador autenticado. */
export async function processTrialManuals(tenantId?: string) {
  const db = createAdminClient()
  if (tenantId) {
    const { error: queueError } = await db.rpc('platform_manual_enqueue', { p_tenant: tenantId })
    if (queueError) throw new Error('manual_enqueue_failed')
  }
  const mail = config()
  if (!mail) return { configured: false, sent: 0, failed: 0 }
  const { data, error } = await db.rpc('platform_manual_claim', tenantId ? { p_tenant: tenantId, p_limit: 1 } : { p_limit: 3 })
  if (error) throw new Error('manual_claim_failed')
  const claims = (data ?? []) as unknown as Claim[]
  if (!claims.length) return { configured: true, sent: 0, failed: 0 }

  // PDF da edição aprovada: objeto privado, verificação de integridade antes do envio.
  let pdf: Uint8Array | null = null
  try {
    const { data: file, error: downloadError } = await db.storage.from(TRIAL_MANUAL_BUCKET).download(TRIAL_MANUAL_PATH)
    if (!downloadError && file && file.size > 0 && file.size <= 2_097_152) {
      const buffer = await file.arrayBuffer()
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), b => b.toString(16).padStart(2, '0')).join('')
      if (hash === TRIAL_MANUAL_SHA256) pdf = new Uint8Array(buffer)
    }
  } catch { /* o arquivo continua privado e a entrega pode ser retomada */ }

  let sent = 0
  let failed = 0
  for (const c of claims) {
    const result = pdf
      ? await sendManualEmail(mail, c.tenant_id, c.recipient, pdf)
      : { ok: false as const, code: 'manual_missing_or_invalid', retry: true }
    const { data: saved, error: saveError } = await db.rpc('platform_manual_finish', {
      p_tenant: c.tenant_id,
      p_claim: c.claim_token,
      p_provider_id: result.ok ? result.id : '',
      p_error: result.ok ? '' : result.code,
      p_retry: !result.ok && result.retry,
    })
    if (saveError || !saved) {
      console.error('[manual] não foi possível registrar o resultado')
      failed++
    } else if (result.ok) {
      sent++
    } else {
      console.error('[manual] tentativa não concluída:', result.code)
      failed++
    }
  }
  return { configured: true, sent, failed }
}
