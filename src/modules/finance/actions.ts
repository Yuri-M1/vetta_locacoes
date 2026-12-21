'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { isValidISODate } from '@/lib/periods'
import {
  adjustmentSchema, depositSchema, endRecurrenceSchema, expenseSchema, payPayableSchema, paymentSchema, receivableDeleteSchema,
  receivableEditSchema, recurrenceSchema, reverseSchema,
} from '@/schemas/finance'
import { cancelSchema } from '@/schemas/maintenance'

const id = z.uuid()

function refresh() {
  // Recebimentos e despesas afetam parcelas, locações, painel e relatórios.
  revalidatePath('/', 'layout')
}

async function rpc(fn: string, args: Record<string, unknown>) {
  const supabase = await createClient()
  // Nomes de função fixos nesta unidade; argumentos já validados pelo Zod.
  return supabase.rpc(fn as never, args as never) as unknown as Promise<{ data: unknown; error: { code?: string; message?: string } | null }>
}

// --- Contas a receber -------------------------------------------------------------

export type LateCharges = {
  days_late: number
  grace_days: number
  fine: number
  interest: number
  fine_percent: number | null
  interest_percent: number | null
  contracted: boolean
  balance: number
}

export async function lateChargesAction(receivableId: string, paidOn: string): Promise<ActionResult<LateCharges>> {
  await requirePermission('finance.manage')
  if (!id.safeParse(receivableId).success || !isValidISODate(paidOn)) return { ok: false, error: 'Parâmetros inválidos.' }
  const { data, error } = await rpc('receivable_late_charges', { p_receivable: receivableId, p_paid_on: paidOn })
  if (error) return dbError(error, 'Não foi possível calcular juros e multa.')
  return { ok: true, data: data as LateCharges }
}

export async function payReceivableAction(receivableId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  await requirePermission('finance.manage')
  if (!id.safeParse(receivableId).success) return { ok: false, error: 'Parcela inválida.' }
  const parsed = paymentSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  const { data, error } = await rpc('receivable_pay', {
    p_receivable: receivableId, p_paid_on: v.paid_on, p_amount: v.amount, p_method: v.method, p_reference: v.reference,
    p_notes: v.notes, p_fine: v.fine, p_interest: v.interest, p_discount: v.discount, p_discount_reason: v.discount_reason,
  })
  if (error) return dbError(error, 'Não foi possível registrar o recebimento.')
  refresh()
  return { ok: true, message: 'Recebimento registrado.', data: { id: data as string } }
}

export async function adjustReceivableAction(receivableId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('finance.manage')
  if (!id.safeParse(receivableId).success) return { ok: false, error: 'Parcela inválida.' }
  const parsed = adjustmentSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  const { error } = await rpc('receivable_adjust', {
    p_receivable: receivableId, p_kind: v.kind, p_amount: v.amount, p_reason: v.reason, p_date: v.adjusted_on,
  })
  if (error) return dbError(error, 'Não foi possível registrar o ajuste.')
  refresh()
  return { ok: true, message: 'Ajuste registrado.' }
}

export async function updateReceivableAction(receivableId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('finance.manage')
  if (!id.safeParse(receivableId).success) return { ok: false, error: 'Parcela inválida.' }
  const parsed = receivableEditSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  const { error } = await rpc('receivable_update', {
    p_id: receivableId, p_due_date: v.due_date, p_rent: v.rent, p_fee: v.fee, p_discount: v.discount,
    p_description: v.description, p_reason: v.reason,
  })
  if (error) return dbError(error, 'Não foi possível salvar a parcela.')
  refresh()
  return { ok: true, message: 'Parcela atualizada.' }
}

/** Exclui a parcela (ou a cancela, se houver recibos estornados/ajustes no histórico). */
export async function deleteReceivableAction(receivableId: string, input: unknown): Promise<ActionResult<{ result: 'excluida' | 'cancelada' }>> {
  await requirePermission('finance.manage')
  if (!id.safeParse(receivableId).success) return { ok: false, error: 'Parcela inválida.' }
  const parsed = receivableDeleteSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { data, error } = await rpc('receivable_delete', { p_id: receivableId, p_reason: parsed.data.reason })
  if (error) return dbError(error, 'Não foi possível excluir a parcela.')
  refresh()
  const result = data === 'cancelada' ? 'cancelada' : 'excluida'
  return {
    ok: true,
    message: result === 'excluida' ? 'Parcela excluída.' : 'Parcela excluída (mantida como cancelada por ter recibos estornados ou ajustes).',
    data: { result },
  }
}

export async function reversePaymentAction(paymentId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('finance.manage')
  if (!id.safeParse(paymentId).success) return { ok: false, error: 'Recebimento inválido.' }
  const parsed = reverseSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { error } = await rpc('payment_reverse', { p_payment: paymentId, p_reason: parsed.data.reason })
  if (error) return dbError(error, 'Não foi possível estornar o recebimento.')
  refresh()
  return { ok: true, message: 'Recebimento estornado.' }
}

export async function reverseAdjustmentAction(adjustmentId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('finance.manage')
  if (!id.safeParse(adjustmentId).success) return { ok: false, error: 'Ajuste inválido.' }
  const parsed = reverseSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { error } = await rpc('adjustment_reverse', { p_adjustment: adjustmentId, p_reason: parsed.data.reason })
  if (error) return dbError(error, 'Não foi possível estornar o ajuste.')
  refresh()
  return { ok: true, message: 'Ajuste estornado.' }
}

// --- Caução -----------------------------------------------------------------------

export async function registerDepositAction(rentalId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('finance.manage')
  if (!id.safeParse(rentalId).success) return { ok: false, error: 'Locação inválida.' }
  const parsed = depositSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  const { error } = await rpc('deposit_register', {
    p_rental: rentalId, p_kind: v.kind, p_amount: v.amount, p_date: v.moved_on, p_method: v.method, p_reason: v.reason,
  })
  if (error) return dbError(error, 'Não foi possível registrar o movimento da caução.')
  refresh()
  return { ok: true, message: 'Movimento da caução registrado.' }
}

export async function reverseDepositAction(movementId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('finance.manage')
  if (!id.safeParse(movementId).success) return { ok: false, error: 'Movimento inválido.' }
  const parsed = reverseSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { error } = await rpc('deposit_reverse', { p_movement: movementId, p_reason: parsed.data.reason })
  if (error) return dbError(error, 'Não foi possível estornar o movimento.')
  refresh()
  return { ok: true, message: 'Movimento da caução estornado.' }
}

// --- Despesas operacionais --------------------------------------------------------

export async function createExpenseAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requirePermission('finance.manage')
  const parsed = expenseSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data, error } = await supabase.from('expenses').insert(parsed.data).select('id').single()
  if (error || !data) return dbError(error, 'Não foi possível registrar a despesa.')
  refresh()
  return { ok: true, message: 'Despesa registrada.', data: { id: data.id } }
}

export async function updateExpenseAction(expenseId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('finance.manage')
  if (!id.safeParse(expenseId).success) return { ok: false, error: 'Despesa inválida.' }
  const parsed = expenseSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data, error } = await supabase.from('expenses').update(parsed.data).eq('id', expenseId).select('id')
  if (error) return dbError(error, 'Não foi possível salvar a despesa.')
  if (!data?.length) return { ok: false, error: 'Despesa não encontrada.' }
  refresh()
  return { ok: true, message: 'Despesa atualizada.' }
}

// --- Despesas recorrentes ---------------------------------------------------------

/** Cria (id nulo) ou altera uma despesa recorrente; os lançamentos são gerados no banco. */
export async function saveRecurrenceAction(recurrenceId: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  await requirePermission('finance.manage')
  if (recurrenceId !== null && !id.safeParse(recurrenceId).success) return { ok: false, error: 'Recorrência inválida.' }
  const parsed = recurrenceSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  const { data, error } = await rpc('expense_recurrence_save', {
    p_id: recurrenceId, p_category: v.category, p_vehicle: v.vehicle_id, p_description: v.description, p_amount: v.amount,
    p_frequency: v.frequency, p_start: v.start_date, p_end: v.end_date, p_method: v.payment_method, p_supplier: v.supplier, p_notes: v.notes,
  })
  if (error) return dbError(error, 'Não foi possível salvar a despesa recorrente.')
  refresh()
  return {
    ok: true,
    message: recurrenceId ? 'Despesa recorrente atualizada. Os lançamentos futuros a pagar foram ajustados.' : 'Despesa recorrente criada. Os lançamentos dos próximos 12 meses foram gerados.',
    data: { id: data as string },
  }
}

export async function endRecurrenceAction(recurrenceId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('finance.manage')
  if (!id.safeParse(recurrenceId).success) return { ok: false, error: 'Recorrência inválida.' }
  const parsed = endRecurrenceSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { data, error } = await rpc('expense_recurrence_end', { p_id: recurrenceId, p_end: parsed.data.end_date })
  if (error) return dbError(error, 'Não foi possível encerrar a recorrência.')
  refresh()
  const n = Number(data ?? 0)
  return { ok: true, message: n ? `Recorrência encerrada. ${n} lançamento(s) futuro(s) cancelado(s).` : 'Recorrência encerrada.' }
}

export async function payExpenseAction(expenseId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('finance.manage')
  if (!id.safeParse(expenseId).success) return { ok: false, error: 'Despesa inválida.' }
  const parsed = payPayableSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('expenses')
    .update({ status: 'pago', paid_on: parsed.data.paid_on, payment_method: parsed.data.payment_method })
    .eq('id', expenseId)
    .eq('status', 'pendente')
    .select('id')
  if (error) return dbError(error, 'Não foi possível registrar o pagamento.')
  if (!data?.length) return { ok: false, error: 'Esta despesa não está pendente.' }
  refresh()
  return { ok: true, message: 'Pagamento da despesa registrado.' }
}

export async function cancelExpenseAction(expenseId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('finance.manage')
  if (!id.safeParse(expenseId).success) return { ok: false, error: 'Despesa inválida.' }
  const parsed = cancelSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('expenses')
    .update({ status: 'cancelado', cancel_reason: parsed.data.reason })
    .eq('id', expenseId)
    .neq('status', 'cancelado')
    .select('id')
  if (error) return dbError(error, 'Não foi possível cancelar a despesa.')
  if (!data?.length) return { ok: false, error: 'Despesa não encontrada ou já cancelada.' }
  refresh()
  return { ok: true, message: 'Despesa cancelada.' }
}
