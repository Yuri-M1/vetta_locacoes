'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, uniqueViolation, validationError, type ActionResult } from '@/lib/actions'
import { vehicleSchema } from '@/schemas/vehicles'

const UNIQUE = {
  vehicles_plate_key: ['plate', 'Já existe um veículo com esta placa.'],
  vehicles_renavam_key: ['renavam', 'Já existe um veículo com este Renavam.'],
  vehicles_chassis_key: ['chassis', 'Já existe um veículo com este chassi.'],
} as const satisfies Record<string, [string, string]>

function revalidate(id?: string) {
  revalidatePath('/veiculos')
  if (id) revalidatePath(`/veiculos/${id}`)
  revalidatePath('/dashboard')
}

export async function createVehicleAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requirePermission('vehicles.manage')
  const parsed = vehicleSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { data, error } = await supabase.from('vehicles').insert(parsed.data).select('id').single()
  if (error || !data) return uniqueViolation(error, UNIQUE) ?? dbError(error)

  revalidate()
  return { ok: true, message: 'Veículo cadastrado. Agora envie as fotos.', data: { id: data.id } }
}

export async function updateVehicleAction(id: string, input: unknown): Promise<ActionResult> {
  await requirePermission('vehicles.manage')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Veículo inválido.' }
  const parsed = vehicleSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { data, error } = await supabase.from('vehicles').update(parsed.data).eq('id', id).is('deleted_at', null).select('id')
  if (error) return uniqueViolation(error, UNIQUE) ?? dbError(error)
  if (!data?.length) return { ok: false, error: 'Veículo não encontrado.' }

  revalidate(id)
  return { ok: true, message: 'Veículo atualizado.' }
}

/** Exclusão lógica. O banco impede excluir veículo locado. */
export async function deleteVehicleAction(id: string): Promise<ActionResult> {
  await requirePermission('records.delete')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Veículo inválido.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('vehicles')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .is('deleted_at', null)
    .select('id')
  if (error) return dbError(error, 'Não foi possível excluir o veículo.')
  if (!data?.length) return { ok: false, error: 'Veículo não encontrado.' }

  revalidate()
  return { ok: true, message: 'Veículo excluído.' }
}
