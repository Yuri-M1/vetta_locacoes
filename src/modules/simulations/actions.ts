'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { FipeClient, FipeError, type FipeOption, type FipePrice } from '@/lib/integrations/fipe'
import { FIPE_CATEGORIES, type FipeCategory } from '@/lib/labels'
import { previewPayload, simulationSchema, type SimulationInput } from '@/schemas/simulations'
import type { SimulationMetrics } from './types'

const uuid = z.uuid()

export async function saveSimulationAction(simulationId: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  await requirePermission('simulations.manage')
  if (simulationId !== null && !uuid.safeParse(simulationId).success) return { ok: false, error: 'Simulação inválida.' }
  const parsed = simulationSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const row = parsed.data
  const query = simulationId
    ? supabase.from('rental_simulations').update(row).eq('id', simulationId).select('id').single()
    : supabase.from('rental_simulations').insert(row).select('id').single()
  const { data, error } = await query
  if (error || !data) return dbError(error, 'Não foi possível salvar a simulação.')
  revalidatePath('/simulacoes', 'layout')
  return { ok: true, message: simulationId ? 'Simulação atualizada.' : 'Simulação criada.', data: { id: data.id } }
}

export async function deleteSimulationAction(simulationId: string): Promise<ActionResult> {
  await requirePermission('simulations.manage')
  if (!uuid.safeParse(simulationId).success) return { ok: false, error: 'Simulação inválida.' }
  const supabase = await createClient()
  const { data, error } = await supabase.from('rental_simulations').delete().eq('id', simulationId).select('id')
  if (error) return dbError(error, 'Não foi possível excluir a simulação.')
  if (!data?.length) return { ok: false, error: 'Simulação não encontrada.' }
  revalidatePath('/simulacoes', 'layout')
  return { ok: true, message: 'Simulação excluída.' }
}

/** Prévia do cálculo oficial (no banco) com os valores digitados até agora. Nada é gravado. */
export async function previewSimulationAction(input: Partial<SimulationInput>): Promise<ActionResult<SimulationMetrics>> {
  await requirePermission('simulations.manage')
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rental_simulation_preview', { p_data: previewPayload(input ?? {}) })
  if (error || !data) return dbError(error, 'Não foi possível calcular a prévia.')
  return { ok: true, data: data as unknown as SimulationMetrics }
}

// --- Tabela FIPE ------------------------------------------------------------------

async function fipeCall<T>(category: FipeCategory, fn: (client: FipeClient) => Promise<T>): Promise<ActionResult<T>> {
  await requirePermission('simulations.manage')
  if (!(category in FIPE_CATEGORIES)) return { ok: false, error: 'Tabela FIPE inválida.' }
  try {
    return { ok: true, data: await fn(new FipeClient(undefined, undefined, undefined, category)) }
  } catch (e) {
    if (e instanceof FipeError) return { ok: false, error: e.message }
    console.error('[fipe]', e)
    return { ok: false, error: 'Não foi possível consultar a tabela FIPE agora. Tente novamente ou informe o valor manualmente.' }
  }
}

export async function fipeBrandsAction(category: FipeCategory): Promise<ActionResult<FipeOption[]>> {
  return fipeCall(category, (c) => c.brands())
}

export async function fipeModelsAction(category: FipeCategory, brand: string): Promise<ActionResult<FipeOption[]>> {
  return fipeCall(category, (c) => c.models(String(brand)))
}

export async function fipeYearsAction(category: FipeCategory, brand: string, model: string): Promise<ActionResult<FipeOption[]>> {
  return fipeCall(category, (c) => c.years(String(brand), String(model)))
}

export async function fipePriceAction(category: FipeCategory, brand: string, model: string, year: string): Promise<ActionResult<FipePrice>> {
  return fipeCall(category, (c) => c.price(String(brand), String(model), String(year)))
}
