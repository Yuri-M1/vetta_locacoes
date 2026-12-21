'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { payPayableSchema } from '@/schemas/finance'
import { cancelSchema, maintenanceRecordSchema, plannedMaintenanceSchema } from '@/schemas/maintenance'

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
  // O vínculo com a manutenção prevista só é definido na criação.
  const { planned_maintenance_id: _planned, ...changes } = parsed.data
  void _planned
  const { data, error } = await supabase.from('maintenance_records').update(changes).eq('id', recordId).select('id')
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

// --- Manutenções previstas -----------------------------------------------------------

export async function savePlannedMaintenanceAction(plannedId: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  await requirePermission('maintenance.manage')
  if (plannedId !== null && !id.safeParse(plannedId).success) return { ok: false, error: 'Manutenção prevista inválida.' }
  const parsed = plannedMaintenanceSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data, error } = plannedId
    ? await supabase.from('planned_maintenances').update(parsed.data).eq('id', plannedId).select('id')
    : await supabase.from('planned_maintenances').insert(parsed.data).select('id')
  if (error) return dbError(error, 'Não foi possível salvar a manutenção prevista.')
  if (!data?.length) return { ok: false, error: 'Manutenção prevista não encontrada.' }
  refresh()
  return { ok: true, message: plannedId ? 'Manutenção prevista atualizada.' : 'Manutenção prevista registrada.', data: { id: data[0].id } }
}

export async function cancelPlannedMaintenanceAction(plannedId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('maintenance.cancel')
  if (!id.safeParse(plannedId).success) return { ok: false, error: 'Manutenção prevista inválida.' }
  const parsed = cancelSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('planned_maintenances')
    .update({ status: 'cancelada', cancel_reason: parsed.data.reason })
    .eq('id', plannedId)
    .eq('status', 'prevista')
    .select('id')
  if (error) return dbError(error, 'Não foi possível cancelar a manutenção prevista.')
  if (!data?.length) return { ok: false, error: 'Manutenção prevista não encontrada ou já realizada/cancelada.' }
  refresh()
  return { ok: true, message: 'Manutenção prevista cancelada.' }
}
