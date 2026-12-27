'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePlatformAdmin } from '@/lib/auth/session'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { platformSettingsSchema, tenantPaymentSchema, tenantUpdateSchema } from '@/schemas/platform'
import { createAdminClient } from '@/lib/supabase/admin'
import { cancelOpenCharges, issueCharge } from '@/modules/billing/service'
import { sendPendingEmailsSoon } from '@/modules/emails/service'

const uuid = z.uuid()
const text = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '')

function refresh(tenantId?: string) {
  revalidatePath('/admin')
  revalidatePath('/admin/locadoras')
  if (tenantId) revalidatePath(`/admin/locadoras/${tenantId}`)
}

export async function recordTenantPaymentAction(tenantId: string, fd: FormData): Promise<ActionResult> {
  await requirePlatformAdmin()
  const id = uuid.safeParse(tenantId)
  if (!id.success) return { ok: false, error: 'Locadora inválida.' }
  const parsed = tenantPaymentSchema.safeParse({
    amount: text(fd.get('amount')), paid_on: text(fd.get('paid_on')), months: text(fd.get('months')),
    period_start: text(fd.get('period_start')), method: text(fd.get('method')), notes: text(fd.get('notes')),
  })
  if (!parsed.success) return validationError(parsed.error)
  const d = parsed.data
  const supabase = await createClient()
  const { error } = await supabase.rpc('platform_record_payment', {
    p_tenant: id.data, p_amount: d.amount, p_paid_on: d.paid_on, p_months: d.months,
    p_period_start: d.period_start ?? undefined, p_method: d.method, p_notes: d.notes ?? undefined,
  })
  if (error) return dbError(error)
  // Fatura do Asaas que o pagamento manual já cobre: exclui para a locadora não pagar duas vezes.
  const { data: t } = await createAdminClient().from('tenants').select('paid_until').eq('id', id.data).maybeSingle()
  const cancelled = t?.paid_until ? await cancelOpenCharges(id.data, { onlyDueUntil: t.paid_until }) : 0
  sendPendingEmailsSoon() // comprovante de pagamento
  refresh(id.data)
  return {
    ok: true,
    message: 'Pagamento registrado. O acesso da locadora está liberado até o fim do período.'
      + (cancelled ? ' A fatura em aberto no Asaas foi cancelada.' : ''),
  }
}

export async function reverseTenantPaymentAction(tenantId: string, paymentId: string, fd: FormData): Promise<ActionResult> {
  await requirePlatformAdmin()
  const id = uuid.safeParse(paymentId)
  if (!id.success) return { ok: false, error: 'Pagamento inválido.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('platform_payment_reverse', { p_payment: id.data, p_reason: text(fd.get('reason')) })
  if (error) return dbError(error)
  refresh(tenantId)
  return { ok: true, message: 'Pagamento estornado.' }
}

export async function updateTenantAction(tenantId: string, fd: FormData): Promise<ActionResult> {
  await requirePlatformAdmin()
  const id = uuid.safeParse(tenantId)
  if (!id.success) return { ok: false, error: 'Locadora inválida.' }
  const parsed = tenantUpdateSchema.safeParse({
    name: text(fd.get('name')), price_per_vehicle: text(fd.get('price_per_vehicle')), trial_ends_on: text(fd.get('trial_ends_on')),
    billing_exempt: fd.get('billing_exempt') === 'on', notes: text(fd.get('notes')),
  })
  if (!parsed.success) return validationError(parsed.error)
  const d = parsed.data
  const supabase = await createClient()
  // O teste termina no fim do dia informado (horário de Brasília).
  const { error } = await supabase.rpc('platform_tenant_update', {
    p_tenant: id.data, p_name: d.name, p_price_per_vehicle: d.price_per_vehicle as number, p_trial_ends_at: `${d.trial_ends_on}T23:59:59-03:00`,
    p_billing_exempt: d.billing_exempt, p_notes: d.notes ?? '',
  })
  if (error) return dbError(error)
  refresh(id.data)
  return { ok: true, message: 'Locadora atualizada.' }
}

export async function setTenantSuspendedAction(tenantId: string, suspend: boolean, fd: FormData): Promise<ActionResult> {
  await requirePlatformAdmin()
  const id = uuid.safeParse(tenantId)
  if (!id.success) return { ok: false, error: 'Locadora inválida.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('platform_tenant_suspend', { p_tenant: id.data, p_suspend: suspend, p_reason: text(fd.get('reason')) })
  if (error) return dbError(error)
  refresh(id.data)
  return { ok: true, message: suspend ? 'Locadora suspensa: o acesso foi bloqueado.' : 'Locadora reativada.' }
}

export async function updatePlatformSettingsAction(fd: FormData): Promise<ActionResult> {
  await requirePlatformAdmin()
  const parsed = platformSettingsSchema.safeParse({
    price_per_vehicle: text(fd.get('price_per_vehicle')), trial_days: text(fd.get('trial_days')), grace_days: text(fd.get('grace_days')),
    charge_days_before: text(fd.get('charge_days_before')),
    payment_instructions: text(fd.get('payment_instructions')), contact_email: text(fd.get('contact_email')),
    contact_whatsapp: text(fd.get('contact_whatsapp')),
  })
  if (!parsed.success) return validationError(parsed.error)
  const d = parsed.data
  const supabase = await createClient()
  const { error } = await supabase.rpc('platform_settings_update', {
    p_price_per_vehicle: d.price_per_vehicle, p_trial_days: d.trial_days, p_grace_days: d.grace_days,
    p_payment_instructions: d.payment_instructions ?? '', p_contact_email: d.contact_email ?? '', p_contact_whatsapp: d.contact_whatsapp ?? '',
    p_charge_days_before: d.charge_days_before,
  })
  if (error) return dbError(error)
  revalidatePath('/admin', 'layout')
  return { ok: true, message: 'Configurações salvas.' }
}

/** Gera agora a fatura da locadora no Asaas (ou devolve a que está em aberto). */
export async function issueTenantChargeAction(tenantId: string): Promise<ActionResult> {
  await requirePlatformAdmin()
  const id = uuid.safeParse(tenantId)
  if (!id.success) return { ok: false, error: 'Locadora inválida.' }
  const r = await issueCharge(id.data, { force: true })
  refresh(id.data)
  if (!r.ok) return { ok: false, error: r.error }
  return { ok: true, message: 'Fatura gerada no Asaas e enviada ao cliente.' }
}

/** Cancela (exclui no Asaas) as faturas em aberto da locadora. */
export async function cancelTenantChargesAction(tenantId: string): Promise<ActionResult> {
  await requirePlatformAdmin()
  const id = uuid.safeParse(tenantId)
  if (!id.success) return { ok: false, error: 'Locadora inválida.' }
  const n = await cancelOpenCharges(id.data)
  refresh(id.data)
  return n ? { ok: true, message: 'Fatura cancelada.' } : { ok: false, error: 'Não foi possível cancelar a fatura no Asaas. Tente novamente.' }
}
