'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { driverLeadDecisionSchema } from '@/schemas/driver-leads'
import { sendDecisionEmail, type DecidedLead } from './service'

function revalidate(id: string) {
  revalidatePath('/motoristas/interessados')
  revalidatePath(`/motoristas/interessados/${id}`)
}

/** Aprova ou reprova o motorista interessado e avisa o motorista por e-mail. */
export async function decideDriverLeadAction(id: string, input: unknown): Promise<ActionResult> {
  await requirePermission('drivers.leads')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Cadastro inválido.' }
  const parsed = driverLeadDecisionSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('driver_lead_decide', {
    p_lead: id,
    p_approve: parsed.data.approve,
    p_note: parsed.data.note || undefined,
  })
  if (error || !data) return dbError(error, 'Não foi possível registrar a decisão.')
  revalidate(id)

  const lead = data as unknown as DecidedLead
  const sent = await sendDecisionEmail(lead, String(Date.now()))
  const what = lead.approved ? 'Cadastro aprovado' : 'Cadastro reprovado'
  return sent.ok
    ? { ok: true, message: `${what}. O motorista foi avisado por e-mail.` }
    : { ok: true, message: `${what}, mas o e-mail ao motorista não saiu. Use “Reenviar e-mail” ou avise pelo WhatsApp.` }
}

/** Reenvia ao motorista o e-mail com a decisão atual. */
export async function resendDecisionEmailAction(id: string): Promise<ActionResult> {
  await requirePermission('drivers.leads')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Cadastro inválido.' }
  const supabase = await createClient()
  const { data: lead } = await supabase
    .from('driver_leads')
    .select('id, full_name, email, vehicle_label, status, decision_note, tenant_id')
    .eq('id', id)
    .maybeSingle()
  if (!lead || (lead.status !== 'aprovado' && lead.status !== 'reprovado')) return { ok: false, error: 'Decida o cadastro antes de enviar o e-mail.' }
  const { data: cs } = await supabase
    .from('company_settings')
    .select('trade_name, legal_name, email, whatsapp, phone')
    .eq('tenant_id', lead.tenant_id)
    .maybeSingle()
  const sent = await sendDecisionEmail({
    lead_id: lead.id,
    full_name: lead.full_name,
    email: lead.email,
    vehicle_label: lead.vehicle_label,
    approved: lead.status === 'aprovado',
    note: lead.decision_note,
    company_name: cs?.trade_name?.trim() || cs?.legal_name?.trim() || 'Locadora',
    company_email: cs?.email ?? null,
    company_whatsapp: cs?.whatsapp ?? cs?.phone ?? null,
  }, `reenvio-${Date.now()}`)
  revalidate(id)
  return sent.ok ? { ok: true, message: 'E-mail reenviado ao motorista.' } : { ok: false, error: 'Não foi possível enviar o e-mail agora. Tente mais tarde.' }
}
