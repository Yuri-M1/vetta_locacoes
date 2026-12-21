'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { payPayableSchema } from '@/schemas/finance'
import { cancelSchema, maintenanceRecordSchema } from '@/schemas/maintenance'

const id = z.uuid()

function refresh() {
  // Manutenção afeta veículo (km, alertas), financeiro, painel e relatórios.
  revalidatePath('/', 'layout')
}

export async function createMaintenanceAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requirePermission('maintenance.manage')
  const parsed = maintenanceRecordSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data, error } = await supabase.from('maintenance_records').insert(parsed.data).select('id').single()
  if (error || !data) return dbError(error, 'Não foi possível registrar a manutenção.')
  refresh()
  return { ok: true, message: 'Manutenção registrada.', data: { id: data.id } }
}

export async function updateMaintenanceAction(recordId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('maintenance.manage')
  if (!id.safeParse(recordId).success) return { ok: false, error: 'Manutenção inválida.' }
  const parsed = maintenanceRecordSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data, error } = await supabase.from('maintenance_records').update(parsed.data).eq('id', recordId).select('id')
  if (error) return dbError(error, 'Não foi possível salvar a manutenção.')
  if (!data?.length) return { ok: false, error: 'Manutenção não encontrada.' }
  refresh()
  return { ok: true, message: 'Manutenção atualizada.' }
}

export async function payMaintenanceAction(recordId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('maintenance.manage')
  if (!id.safeParse(recordId).success) return { ok: false, error: 'Manutenção inválida.' }
  const parsed = payPayableSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('maintenance_records')
    .update({ payment_status: 'pago', paid_on: parsed.data.paid_on, payment_method: parsed.data.payment_method })
    .eq('id', recordId)
    .eq('payment_status', 'pendente')
    .select('id')
  if (error) return dbError(error, 'Não foi possível registrar o pagamento.')
  if (!data?.length) return { ok: false, error: 'Esta manutenção não está pendente de pagamento.' }
  refresh()
  return { ok: true, message: 'Pagamento da manutenção registrado.' }
}

export async function cancelMaintenanceAction(recordId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('maintenance.cancel')
  if (!id.safeParse(recordId).success) return { ok: false, error: 'Manutenção inválida.' }
  const parsed = cancelSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('maintenance_records')
    .update({ payment_status: 'cancelado', cancel_reason: parsed.data.reason })
    .eq('id', recordId)
    .neq('payment_status', 'cancelado')
    .select('id')
  if (error) return dbError(error, 'Não foi possível cancelar a manutenção.')
  if (!data?.length) return { ok: false, error: 'Manutenção não encontrada ou já cancelada.' }
  refresh()
  return { ok: true, message: 'Manutenção cancelada.' }
}
