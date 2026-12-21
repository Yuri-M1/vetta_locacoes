'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, uniqueViolation, validationError, type ActionResult } from '@/lib/actions'
import { maintenanceCategorySchema } from '@/schemas/maintenance'

const UNIQUE = { maintenance_categories_name_key: ['name', 'Já existe uma categoria com este nome.'] } as const satisfies Record<string, [string, string]>
const PATH = '/configuracoes/categorias-manutencao'

export async function saveMaintenanceCategoryAction(id: string | null, input: unknown): Promise<ActionResult> {
  await requirePermission('maintenance.categories')
  if (id !== null && !z.uuid().safeParse(id).success) return { ok: false, error: 'Categoria inválida.' }
  const parsed = maintenanceCategorySchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)

  const supabase = await createClient()
  const { data, error } = id
    ? await supabase.from('maintenance_categories').update(parsed.data).eq('id', id).select('id')
    : await supabase.from('maintenance_categories').insert(parsed.data).select('id')
  if (error) return uniqueViolation(error, UNIQUE) ?? dbError(error)
  if (!data?.length) return { ok: false, error: 'Categoria não encontrada.' }

  revalidatePath(PATH)
  return { ok: true, message: id ? 'Categoria atualizada.' : 'Categoria criada.' }
}

export async function toggleMaintenanceCategoryAction(id: string, active: boolean): Promise<ActionResult> {
  await requirePermission('maintenance.categories')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Categoria inválida.' }

  const supabase = await createClient()
  const { data, error } = await supabase.from('maintenance_categories').update({ active }).eq('id', id).select('id')
  if (error) return dbError(error)
  if (!data?.length) return { ok: false, error: 'Categoria não encontrada.' }

  revalidatePath(PATH)
  return { ok: true, message: active ? 'Categoria reativada.' : 'Categoria desativada. Ela deixa de aparecer em novas manutenções.' }
}
