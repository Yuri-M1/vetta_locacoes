'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, uniqueViolation, validationError, type ActionResult } from '@/lib/actions'
import { driverSchema } from '@/schemas/drivers'

const UNIQUE = {
  drivers_cpf_key: ['cpf', 'Já existe um motorista com este CPF.'],
  drivers_cnh_key: ['cnh_number', 'Já existe um motorista com esta CNH.'],
} as const satisfies Record<string, [string, string]>

export async function createDriverAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requirePermission('drivers.manage')
  const parsed = driverSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { data, error } = await supabase.from('drivers').insert(parsed.data).select('id').single()
  if (error || !data) return uniqueViolation(error, UNIQUE) ?? dbError(error)

  revalidatePath('/motoristas')
  revalidatePath('/dashboard')
  return { ok: true, message: 'Motorista cadastrado. Agora envie as fotos dos documentos.', data: { id: data.id } }
}

export async function updateDriverAction(id: string, input: unknown): Promise<ActionResult> {
  await requirePermission('drivers.manage')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Motorista inválido.' }
  const parsed = driverSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { data, error } = await supabase.from('drivers').update(parsed.data).eq('id', id).is('deleted_at', null).select('id')
  if (error) return uniqueViolation(error, UNIQUE) ?? dbError(error)
  if (!data?.length) return { ok: false, error: 'Motorista não encontrado.' }

  revalidatePath('/motoristas')
  revalidatePath(`/motoristas/${id}`)
  revalidatePath('/dashboard')
  return { ok: true, message: 'Cadastro atualizado.' }
}

/** Exclusão lógica (o histórico é preservado). Restrita a administradores e gerentes. */
export async function deleteDriverAction(id: string): Promise<ActionResult> {
  await requirePermission('records.delete')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Motorista inválido.' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('drivers')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .is('deleted_at', null)
    .select('id')
  if (error) return dbError(error, 'Não foi possível excluir o motorista.')
  if (!data?.length) return { ok: false, error: 'Motorista não encontrado.' }

  revalidatePath('/motoristas')
  revalidatePath('/dashboard')
  return { ok: true, message: 'Motorista excluído.' }
}
