'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { dbError, uniqueViolation, validationError, type ActionResult } from '@/lib/actions'
import {
  activateSchema, activeRentalEditSchema, activeRentalPreviewSchema, amendSchema, cancelSchema, changeVehicleSchema, closeSchema,
  reasonSchema, renewSchema, rentalSchema,
} from '@/schemas/rentals'
import { requiredDate } from '@/schemas/common'
import { parseBRL } from '@/lib/br/money'
import { BILLING_PERIODS } from '@/lib/labels'
import { syncContractWithRental } from '@/modules/contracts/service'

const UNIQUE = {
  rentals_vehicle_open_key: ['vehicle_id', 'Este veículo já está reservado ou locado em outra locação em aberto.'],
  rentals_driver_open_key: ['driver_id', 'Este motorista já tem uma locação em aberto. Só o administrador autoriza outra simultânea.'],
} as const satisfies Record<string, [string, string]>

const id = z.uuid()

function refresh() {
  // Locação afeta listas e detalhes de locações, veículos, motoristas e o painel.
  revalidatePath('/', 'layout')
}

export async function createRentalAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const profile = await requirePermission('rentals.manage')
  const parsed = rentalSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  if (parsed.data.allow_concurrent && !can(profile.role, 'rentals.concurrent')) {
    return { ok: false, error: 'Somente o administrador autoriza locações simultâneas.' }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.from('rentals').insert(parsed.data).select('id').single()
  if (error || !data) return uniqueViolation(error, UNIQUE) ?? dbError(error)
  // Contrato gerado automaticamente; se faltar algum dado, a locação fica salva e o aviso aparece na aba Contrato.
  const contract = await syncContractWithRental(supabase, data.id)
  refresh()
  return {
    ok: true,
    message: contract?.ok
      ? 'Locação cadastrada e contrato gerado. Envie o contrato ao motorista na aba Contrato.'
      : `Locação cadastrada. O contrato não foi gerado: ${contract && !contract.ok ? contract.error : 'verifique a aba Contrato.'}`,
    data: { id: data.id },
  }
}

export async function updateRentalAction(rentalId: string, input: unknown): Promise<ActionResult> {
  const profile = await requirePermission('rentals.manage')
  if (!id.safeParse(rentalId).success) return { ok: false, error: 'Locação inválida.' }
  const parsed = rentalSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  if (parsed.data.allow_concurrent && !can(profile.role, 'rentals.concurrent')) {
    return { ok: false, error: 'Somente o administrador autoriza locações simultâneas.' }
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('rentals')
    .update(parsed.data)
    .eq('id', rentalId)
    .in('status', ['pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado'])
    .select('id')
  if (error) return uniqueViolation(error, UNIQUE) ?? dbError(error)
  if (!data?.length) return { ok: false, error: 'Só é possível editar locações que ainda não começaram.' }
  const contract = await syncContractWithRental(supabase, rentalId)
  refresh()
  if (contract && !contract.ok) return { ok: true, message: `Locação atualizada. O contrato não foi regenerado: ${contract.error}` }
  return { ok: true, message: contract?.ok ? `Locação atualizada. Nova versão do contrato gerada (v${contract.data?.version}).` : 'Locação atualizada.' }
}

// --- Edição de locação em andamento (ativa ou suspensa) ------------------------

export type ActiveEditPlan = {
  changes: string[]
  schedule_changed: boolean
  kept_paid: number
  kept_open: number
  removed: { id: string; installment_number: number; period_start: string; period_end: string; due_date: string; total: number; history: boolean }[]
  removed_total: number
  created: { period_start: string; period_end: string; due_date: string; days: number; period_days: number; total: number }[]
  created_total: number
  deleted: number
  canceled: number
}

/** Campos da locação enviados à função do banco (sem o motivo). */
function editPayload(v: Record<string, unknown>) {
  const { edit_reason: _reason, ...fields } = v
  void _reason
  return fields
}

export async function previewActiveEditAction(rentalId: string, input: unknown): Promise<ActionResult<ActiveEditPlan>> {
  await requirePermission('rentals.amend')
  if (!id.safeParse(rentalId).success) return { ok: false, error: 'Locação inválida.' }
  const parsed = activeRentalPreviewSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Revise os campos.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rental_edit_preview', { p_id: rentalId, p_data: editPayload(parsed.data) as never })
  if (error) return dbError(error, 'Não foi possível calcular as alterações.')
  return { ok: true, data: data as unknown as ActiveEditPlan }
}

export async function updateActiveRentalAction(rentalId: string, input: unknown): Promise<ActionResult> {
  const profile = await requirePermission('rentals.amend')
  if (!id.safeParse(rentalId).success) return { ok: false, error: 'Locação inválida.' }
  const parsed = activeRentalEditSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  if (parsed.data.allow_concurrent && !can(profile.role, 'rentals.concurrent')) {
    return { ok: false, error: 'Somente o administrador autoriza locações simultâneas.' }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rental_edit', {
    p_id: rentalId, p_data: editPayload(parsed.data) as never, p_reason: parsed.data.edit_reason,
  })
  if (error) return uniqueViolation(error, UNIQUE) ?? dbError(error, 'Não foi possível salvar as alterações.')
  const plan = data as unknown as ActiveEditPlan
  // Contrato ainda não assinado acompanha as novas condições; o assinado não muda.
  const contract = await syncContractWithRental(supabase, rentalId)
  refresh()
  const parts = ['Locação atualizada.']
  if (plan.schedule_changed) {
    parts.push(`${plan.deleted + plan.canceled} parcela(s) em aberto refeita(s), ${plan.created.length} gerada(s); parcelas pagas mantidas.`)
  }
  if (contract?.ok) parts.push(`Nova versão do contrato gerada (v${contract.data?.version}).`)
  return { ok: true, message: parts.join(' ') }
}

// --- Prévia do cronograma (cálculo oficial no banco) ---------------------------

const previewSchema = z.object({
  start_date: requiredDate('o início'),
  expected_end_date: requiredDate('o término'),
  first_due_date: requiredDate('o primeiro vencimento'),
  billing_period: z.enum(Object.keys(BILLING_PERIODS) as ['semanal', 'mensal']),
  rent_amount: z.string(),
  fee_amount: z.string(),
  discount_amount: z.string(),
})

export type SchedulePreview = {
  rows: { seq: number; period_start: string; period_end: string; due_date: string; days: number; period_days: number; total_amount: number }[]
  total: number
}

export async function previewScheduleAction(input: unknown): Promise<ActionResult<SchedulePreview>> {
  await requirePermission('rentals.manage')
  const parsed = previewSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Preencha datas, periodicidade e valor para ver as parcelas.' }
  const v = parsed.data
  const rent = parseBRL(v.rent_amount)
  if (!rent || rent <= 0 || v.expected_end_date <= v.start_date) {
    return { ok: false, error: 'Preencha datas, periodicidade e valor para ver as parcelas.' }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rental_schedule_preview', {
    p_start: v.start_date,
    p_end: v.expected_end_date,
    p_first_due: v.first_due_date,
    p_period: v.billing_period,
    p_rent: rent,
    p_fee: parseBRL(v.fee_amount) ?? 0,
    p_discount: parseBRL(v.discount_amount) ?? 0,
  })
  if (error) return dbError(error, 'Não foi possível calcular as parcelas.')
  const rows = (data ?? []).map((r) => ({ ...r, total_amount: Number(r.total_amount) }))
  return { ok: true, data: { rows, total: Math.round(rows.reduce((s, r) => s + r.total_amount, 0) * 100) / 100 } }
}

// --- Operações -------------------------------------------------------------------

async function rpc(fn: string, args: Record<string, unknown>) {
  const supabase = await createClient()
  // Os nomes vêm de uma lista fixa nesta mesma unidade; argumentos já validados pelo Zod.
  return supabase.rpc(fn as never, args as never) as unknown as Promise<{ data: unknown; error: { code?: string; message?: string } | null }>
}

function invalidId(rentalId: string): ActionResult | null {
  return id.safeParse(rentalId).success ? null : { ok: false, error: 'Locação inválida.' }
}

export async function activateRentalAction(rentalId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('rentals.manage')
  const bad = invalidId(rentalId)
  if (bad) return bad
  const parsed = activateSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { data, error } = await rpc('rental_activate', { p_id: rentalId, p_odometer_start: parsed.data.odometer_start })
  if (error) return dbError(error, 'Não foi possível ativar a locação.')
  refresh()
  return { ok: true, message: `Locação ativada. ${data} parcela(s) gerada(s).` }
}

export async function suspendRentalAction(rentalId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('rentals.manage')
  const bad = invalidId(rentalId)
  if (bad) return bad
  const parsed = reasonSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { error } = await rpc('rental_suspend', { p_id: rentalId, p_reason: parsed.data.reason })
  if (error) return dbError(error, 'Não foi possível suspender a locação.')
  refresh()
  return { ok: true, message: 'Locação suspensa.' }
}

export async function resumeRentalAction(rentalId: string): Promise<ActionResult> {
  await requirePermission('rentals.manage')
  const bad = invalidId(rentalId)
  if (bad) return bad
  const { error } = await rpc('rental_resume', { p_id: rentalId })
  if (error) return dbError(error, 'Não foi possível retomar a locação.')
  refresh()
  return { ok: true, message: 'Locação retomada.' }
}

export type ClosePreview = {
  km_driven: number
  km_allowed: number | null
  km_excess: number
  excess_amount: number
  canceled_count: number
  canceled_amount: number
  partial_installment: number | null
  partial_paid: boolean
  partial_old_amount: number | null
  partial_new_amount: number | null
  extends: boolean
}

export async function closePreviewAction(rentalId: string, endDate: string, odometerEnd: string): Promise<ActionResult<ClosePreview>> {
  await requirePermission('rentals.manage')
  const bad = invalidId(rentalId)
  if (bad) return bad
  if (!requiredDate('a data').safeParse(endDate).success) return { ok: false, error: 'Informe a data de devolução.' }
  const km = odometerEnd.trim() === '' ? null : Number(odometerEnd.replace(/\./g, ''))
  const { data, error } = await rpc('rental_close_preview', {
    p_id: rentalId,
    p_end: endDate,
    p_odometer_end: km !== null && Number.isInteger(km) ? km : null,
  })
  if (error) return dbError(error, 'Não foi possível calcular o encerramento.')
  return { ok: true, data: data as ClosePreview }
}

export async function closeRentalAction(rentalId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('rentals.manage')
  const bad = invalidId(rentalId)
  if (bad) return bad
  const parsed = closeSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  const { error } = await rpc('rental_close', {
    p_id: rentalId, p_end: v.end_date, p_odometer_end: v.odometer_end, p_vehicle_status: v.vehicle_status, p_notes: v.notes,
  })
  if (error) return dbError(error, 'Não foi possível encerrar a locação.')
  refresh()
  return { ok: true, message: 'Locação encerrada.' }
}

export async function cancelRentalAction(rentalId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('rentals.manage')
  const bad = invalidId(rentalId)
  if (bad) return bad
  const parsed = cancelSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { error } = await rpc('rental_cancel', { p_id: rentalId, p_reason: parsed.data.reason, p_vehicle_status: parsed.data.vehicle_status })
  if (error) return dbError(error, 'Não foi possível cancelar a locação.')
  refresh()
  return { ok: true, message: 'Locação cancelada.' }
}

export async function renewRentalAction(rentalId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('rentals.amend')
  const bad = invalidId(rentalId)
  if (bad) return bad
  const parsed = renewSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { data, error } = await rpc('rental_renew', { p_id: rentalId, p_new_end: parsed.data.new_end, p_notes: parsed.data.notes })
  if (error) return dbError(error, 'Não foi possível renovar a locação.')
  refresh()
  return { ok: true, message: `Locação renovada. ${data} parcela(s) gerada(s).` }
}

export async function amendRentalAction(rentalId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('rentals.amend')
  const bad = invalidId(rentalId)
  if (bad) return bad
  const parsed = amendSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  const { data, error } = await rpc('rental_amend', {
    p_id: rentalId, p_effective: v.effective, p_period: v.billing_period, p_rent: v.rent_amount,
    p_fee: v.fee_amount, p_discount: v.discount_amount, p_notes: v.notes,
  })
  if (error) return dbError(error, 'Não foi possível registrar o aditamento.')
  refresh()
  return { ok: true, message: `Aditamento registrado. ${data} parcela(s) gerada(s) com as novas condições.` }
}

export async function changeVehicleAction(rentalId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('rentals.manage')
  const bad = invalidId(rentalId)
  if (bad) return bad
  const parsed = changeVehicleSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  const { error } = await rpc('rental_change_vehicle', {
    p_id: rentalId, p_new_vehicle: v.new_vehicle_id, p_date: v.change_date, p_odometer_old_end: v.odometer_old_end,
    p_odometer_new_start: v.odometer_new_start, p_old_vehicle_status: v.old_vehicle_status, p_notes: v.notes,
  })
  if (error) return dbError(error, 'Não foi possível trocar o veículo.')
  refresh()
  return { ok: true, message: 'Veículo trocado.' }
}
