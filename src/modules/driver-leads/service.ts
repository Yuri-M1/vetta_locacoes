import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { resendConfigured, sendEmail } from '@/lib/integrations/resend'
import { leadConfirmationEmail, leadDecisionEmail, leadTenantNoticeEmail } from './emails'

/** O que driver_lead_submit devolve (para os e-mails). */
export type SubmittedLead = {
  lead_id: string
  tenant_id: string
  full_name: string
  email: string
  vehicle_label: string
  company_name: string
  company_email: string | null
  company_whatsapp: string | null
  admins: { id: string; email: string; name: string | null }[]
}

/** O que driver_lead_decide devolve. */
export type DecidedLead = {
  lead_id: string
  full_name: string
  email: string
  vehicle_label: string
  approved: boolean
  note: string | null
  company_name: string
  company_email: string | null
  company_whatsapp: string | null
}

async function markSent(leadId: string, kind: 'confirmacao' | 'locadora' | 'decisao') {
  const { error } = await createAdminClient().rpc('driver_lead_email_sent', { p_lead: leadId, p_kind: kind })
  if (error) console.error('[interessados] registro do e-mail', kind, error.message)
}

/** Confirmação ao motorista e aviso aos administradores da locadora (depois do envio do cadastro). */
export async function sendSubmissionEmails(lead: SubmittedLead, submittedAt: Date = new Date()): Promise<void> {
  if (!resendConfigured()) return
  const base = {
    leadId: lead.lead_id,
    fullName: lead.full_name,
    vehicleLabel: lead.vehicle_label,
    companyName: lead.company_name,
    companyWhatsapp: lead.company_whatsapp,
    submittedAt,
  }

  const confirmation = leadConfirmationEmail(base)
  const r1 = await sendEmail({
    to: [lead.email],
    subject: confirmation.subject,
    html: confirmation.html,
    text: confirmation.text,
    idempotencyKey: `rodatrampo-interessado-${lead.lead_id}-confirmacao`,
    replyTo: lead.company_email,
    tags: { tipo: 'interessado_confirmacao' },
  })
  if (r1.ok) await markSent(lead.lead_id, 'confirmacao')
  else console.error('[interessados] confirmação', r1.error)

  const admins = [...new Set(lead.admins.map((a) => a.email).filter(Boolean))]
  if (admins.length === 0) return
  const notice = leadTenantNoticeEmail(base)
  const r2 = await sendEmail({
    to: admins,
    subject: notice.subject,
    html: notice.html,
    text: notice.text,
    idempotencyKey: `rodatrampo-interessado-${lead.lead_id}-locadora`,
    tags: { tipo: 'interessado_locadora' },
  })
  if (r2.ok) await markSent(lead.lead_id, 'locadora')
  else console.error('[interessados] aviso à locadora', r2.error)
}

/** Resultado da análise ao motorista (a resposta vai para o e-mail da locadora). */
export async function sendDecisionEmail(lead: DecidedLead, attempt: string): Promise<{ ok: boolean; error?: string }> {
  if (!resendConfigured()) return { ok: false, error: 'O envio de e-mails não está configurado.' }
  const email = leadDecisionEmail({
    leadId: lead.lead_id,
    fullName: lead.full_name,
    vehicleLabel: lead.vehicle_label,
    companyName: lead.company_name,
    companyWhatsapp: lead.company_whatsapp,
    approved: lead.approved,
    note: lead.note,
  })
  const r = await sendEmail({
    to: [lead.email],
    subject: email.subject,
    html: email.html,
    text: email.text,
    idempotencyKey: `rodatrampo-interessado-${lead.lead_id}-decisao-${attempt}`.slice(0, 256),
    replyTo: lead.company_email,
    tags: { tipo: lead.approved ? 'interessado_aprovado' : 'interessado_reprovado' },
  })
  if (!r.ok) {
    console.error('[interessados] decisão', r.error)
    return { ok: false, error: r.error }
  }
  await markSent(lead.lead_id, 'decisao')
  return { ok: true }
}
