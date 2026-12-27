import 'server-only'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { resendConfigured, sendEmail } from '@/lib/integrations/resend'
import { renderEmail, type EmailData, type EmailKind } from './templates'

type Pending = { tenant_id: string; kind: EmailKind; ref: string; recipients: string[]; data: EmailData }

export type ProcessResult = { configured: boolean; pending: number; sent: number; failed: number }

/**
 * Envia os e-mails automáticos pendentes (o banco decide quais: platform_email_pending).
 * Cada envio é reservado antes (platform_email_claim) e registrado depois: nada sai duas vezes,
 * e falhas são tentadas de novo pelo agendador (até 3 vezes).
 */
export async function processPendingEmails(limit = 50): Promise<ProcessResult> {
  if (!resendConfigured()) return { configured: false, pending: 0, sent: 0, failed: 0 }
  const db = createAdminClient()
  const { data, error } = await db.rpc('platform_email_pending', { p_limit: limit })
  if (error) throw new Error('Não foi possível listar os e-mails pendentes.')
  const rows = (data ?? []) as Pending[]
  let sent = 0
  let failed = 0
  for (const row of rows) {
    const { data: id } = await db.rpc('platform_email_claim', {
      p_tenant: row.tenant_id, p_kind: row.kind, p_ref: row.ref, p_recipients: row.recipients,
    })
    if (!id) continue
    const email = renderEmail(row.kind, row.data)
    const r = await sendEmail({
      to: row.recipients,
      subject: email.subject,
      html: email.html,
      text: email.text,
      idempotencyKey: `rodatrampo-${row.tenant_id}-${row.kind}-${row.ref}`.slice(0, 256),
      replyTo: row.data.contact_email ?? null,
      tags: { tipo: row.kind },
    })
    await db.rpc('platform_email_result', {
      p_id: id as string, p_ok: r.ok, p_provider_id: r.ok ? r.id : '', p_error: r.ok ? '' : r.error,
    })
    if (r.ok) sent++
    else {
      failed++
      console.error('[e-mails]', row.kind, r.error)
    }
  }
  return { configured: true, pending: rows.length, sent, failed }
}

/** Envia os pendentes logo depois da resposta (cadastro, pagamento). O agendador cobre falhas. */
export function sendPendingEmailsSoon() {
  if (!resendConfigured()) return
  after(async () => {
    try {
      await processPendingEmails(20)
    } catch (e) {
      console.error('[e-mails] envio imediato', e instanceof Error ? e.message : e)
    }
  })
}
