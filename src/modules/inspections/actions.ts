'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requirePermission } from '@/lib/auth/session'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { cancelInspectionSchema, inspectionPhotoSchema, inspectionSchema } from '@/schemas/inspections'
import { INSPECTIONS_BUCKET, type InspectionKind } from './config'

const FILE_NAME = /^[0-9a-f-]{36}(\.thumb)?\.(jpg|jpeg|png|webp)$/

function revalidate(id: string, rentalId?: string | null) {
  revalidatePath(`/vistorias/${id}`)
  revalidatePath('/vistorias')
  if (rentalId) revalidatePath(`/locacoes/${rentalId}`)
}

/** Inicia a vistoria (rascunho) e abre a tela de registro. */
export async function createInspectionAction(rentalId: string, kind: InspectionKind): Promise<ActionResult<{ id: string }>> {
  await requirePermission('rentals.manage')
  if (!z.uuid().safeParse(rentalId).success || (kind !== 'entrega' && kind !== 'devolucao')) return { ok: false, error: 'Dados inválidos.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('inspection_create', { p_rental: rentalId, p_kind: kind })
  if (error) {
    if (error.code === '23505') return { ok: false, error: error.message }
    return dbError(error, 'Não foi possível iniciar a vistoria.')
  }
  revalidatePath(`/locacoes/${rentalId}`)
  revalidatePath('/vistorias')
  redirect(`/vistorias/${data}`)
}

/** Grava os dados do rascunho. */
export async function saveInspectionAction(id: string, input: unknown): Promise<ActionResult> {
  await requirePermission('rentals.manage')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Vistoria inválida.' }
  const parsed = inspectionSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const v = parsed.data
  const supabase = await createClient()
  const { error } = await supabase.rpc('inspection_save', {
    p_id: id,
    p_performed_at: v.performedAt,
    p_odometer: v.odometer as number,
    p_fuel: v.fuel as number,
    p_condition: v.condition as never,
    p_checklist: v.checklist,
    p_accessories: v.accessories,
    p_notes: v.notes,
  })
  if (error) return dbError(error, 'Não foi possível salvar a vistoria.')
  revalidatePath(`/vistorias/${id}`)
  return { ok: true, message: 'Vistoria salva.' }
}

/** Conclui (depois de salvar): o banco confere dados e fotos obrigatórias. */
export async function finishInspectionAction(id: string): Promise<ActionResult> {
  await requirePermission('rentals.manage')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Vistoria inválida.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('inspection_finish', { p_id: id })
  if (error) return dbError(error, 'Não foi possível concluir a vistoria.')
  const { data } = await supabase.from('inspections').select('rental_id').eq('id', id).single()
  revalidate(id, data?.rental_id)
  return { ok: true, message: 'Vistoria concluída. O relatório em PDF já pode ser baixado.' }
}

export async function cancelInspectionAction(id: string, input: unknown): Promise<ActionResult> {
  await requirePermission('rentals.manage')
  if (!z.uuid().safeParse(id).success) return { ok: false, error: 'Vistoria inválida.' }
  const parsed = cancelInspectionSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { error } = await supabase.rpc('inspection_cancel', { p_id: id, p_reason: parsed.data.reason })
  if (error) return dbError(error, 'Não foi possível cancelar a vistoria.')
  const { data } = await supabase.from('inspections').select('rental_id').eq('id', id).single()
  revalidate(id, data?.rental_id)
  return { ok: true, message: 'Vistoria cancelada.' }
}

/**
 * Registra uma foto já enviada pelo navegador ao bucket privado (upload protegido por RLS).
 * Confere caminho (pasta da vistoria e do tipo) e existência do arquivo; o banco recusa
 * fotos em vistoria concluída.
 */
export async function registerInspectionPhotoAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requirePermission('rentals.manage')
  const parsed = inspectionPhotoSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Dados da foto inválidos.' }
  const p = parsed.data
  const prefix = `${p.inspectionId}/${p.kind}/`
  const valid = (path: string) => path.startsWith(prefix) && FILE_NAME.test(path.slice(prefix.length))
  if (!valid(p.path) || (p.thumbPath && !valid(p.thumbPath))) return { ok: false, error: 'Caminho de arquivo inválido.' }

  const supabase = await createClient()
  const { data: exists } = await supabase.storage.from(INSPECTIONS_BUCKET).exists(p.path)
  if (!exists) return { ok: false, error: 'A foto não foi encontrada no armazenamento. Envie novamente.' }

  const { data, error } = await supabase
    .from('inspection_photos')
    .insert({
      inspection_id: p.inspectionId, kind: p.kind, caption: p.caption, storage_path: p.path, thumb_path: p.thumbPath,
      mime_type: p.mimeType, size_bytes: p.sizeBytes, sha256: p.sha256,
    })
    .select('id')
    .single()
  if (error || !data) {
    await removeUnreferenced([p.path, p.thumbPath])
    return dbError(error, 'Não foi possível registrar a foto.')
  }
  revalidatePath(`/vistorias/${p.inspectionId}`)
  return { ok: true, message: 'Foto enviada.', data: { id: data.id } }
}

/** Remove uma foto de vistoria em andamento (o banco recusa se já estiver concluída). */
export async function deleteInspectionPhotoAction(photoId: string): Promise<ActionResult> {
  await requirePermission('rentals.manage')
  if (!z.uuid().safeParse(photoId).success) return { ok: false, error: 'Foto inválida.' }
  const supabase = await createClient()
  const { data: row } = await supabase.from('inspection_photos').select('inspection_id, storage_path, thumb_path').eq('id', photoId).maybeSingle()
  if (!row) return { ok: false, error: 'Foto não encontrada.' }
  const { error } = await supabase.from('inspection_photos').delete().eq('id', photoId)
  if (error) return dbError(error, 'Não foi possível remover a foto.')
  // O registro já saiu (a RLS e o trigger autorizaram); o objeto é removido com a service role,
  // porque a política do bucket só permite remoção a administradores e gerentes.
  await removeObjects([row.storage_path, row.thumb_path])
  revalidatePath(`/vistorias/${row.inspection_id}`)
  return { ok: true, message: 'Foto removida.' }
}

/**
 * Limpeza de upload cujo registro falhou. Nunca remove um caminho que já pertence a uma
 * foto registrada (ex.: alguém reenviando o caminho de uma vistoria concluída).
 */
async function removeUnreferenced(paths: (string | null)[]) {
  const list = paths.filter((p): p is string => Boolean(p))
  if (!list.length) return
  const admin = createAdminClient()
  const quoted = list.map((p) => `"${p.replace(/"/g, '')}"`).join(',')
  const { data: used, error } = await admin.from('inspection_photos').select('storage_path, thumb_path')
    .or(`storage_path.in.(${quoted}),thumb_path.in.(${quoted})`)
  if (error) return console.error('[inspections] orphan check', error)
  const taken = new Set((used ?? []).flatMap((u) => [u.storage_path, u.thumb_path]))
  await removeObjects(list.filter((p) => !taken.has(p)))
}

async function removeObjects(paths: (string | null)[]) {
  const list = paths.filter((p): p is string => Boolean(p))
  if (!list.length) return
  const { error } = await createAdminClient().storage.from(INSPECTIONS_BUCKET).remove(list)
  if (error) console.error('[inspections] remove', error)
}
