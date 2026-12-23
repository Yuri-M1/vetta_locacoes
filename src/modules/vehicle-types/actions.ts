'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, uniqueViolation, validationError, type ActionResult } from '@/lib/actions'
import { vehicleTypeSchema } from '@/schemas/vehicle-types'

const UNIQUE = { vehicle_types_name_key: ['name', 'Já existe um tipo de veículo com este nome.'] } as const satisfies Record<string, [string, string]>
const PATH = '/configuracoes/tipos-veiculo'

export async function saveVehicleTypeAction(id: string | null, input: unknown): Promise<ActionResult> {
  await requirePermission('vehicles.types')
  if (id !== null && !z.uuid().safeParse(id).success) return { ok: false, error: 'Tipo de veículo inválido.' }
  const parsed = vehicleTypeSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { data, error } = id
    ? await supabase.from('vehicle_types').update(parsed.data).eq('id', id).select('id')
    : await supabase.from('vehicle_types').insert(parsed.data).select('id')
  if (error) return uniqueViolation(error, UNIQUE) ?? dbError(error)
  if (!data?.length) return { ok: false, error: 'Tipo de veículo não encontrado.' }

  revalidatePath(PATH)
  revalidatePath('/veiculos')
  return { ok: true, message: id ? 'Tipo de veículo atualizado.' : 'Tipo de veículo criado.' }
}

export async function toggleVehicleTypeAction(id: string, active: boolean): Promise<ActionResult> {
  await requirePermission('vehicles.types')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Tipo de veículo inválido.' }

  const supabase = await createClient()
  if (!active) {
    const { count } = await supabase.from('vehicle_types').select('id', { count: 'exact', head: true }).eq('active', true).neq('id', id)
    if (!count) return { ok: false, error: 'Mantenha pelo menos um tipo de veículo ativo.' }
  }
  const { data, error } = await supabase.from('vehicle_types').update({ active }).eq('id', id).select('id')
  if (error) return dbError(error)
  if (!data?.length) return { ok: false, error: 'Tipo de veículo não encontrado.' }

  revalidatePath(PATH)
  return { ok: true, message: active ? 'Tipo de veículo reativado.' : 'Tipo de veículo desativado. Os veículos que já têm este tipo continuam com ele.' }
}
