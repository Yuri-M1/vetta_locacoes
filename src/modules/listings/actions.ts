'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { listingSchema } from '@/schemas/listings'
import { buildCaption, hasTerms, type ListingAd } from './format'

const uuid = z.uuid()
const AD_IMAGE = /^[0-9a-f-]{36}\/anuncios\/[0-9a-f-]{36}\.jpg$/

function refresh(vehicleId: string) {
  revalidatePath(`/veiculos/${vehicleId}`)
  revalidatePath('/admin/anuncios')
}

/** Grava as condições do anúncio (cria na primeira vez). */
export async function saveListingAction(vehicleId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('vehicles.listing')
  if (!uuid.safeParse(vehicleId).success) return { ok: false, error: 'Veículo inválido.' }
  const parsed = listingSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { data: existing } = await supabase.from('vehicle_listings').select('id').eq('vehicle_id', vehicleId).maybeSingle()
  const { error } = existing
    ? await supabase.from('vehicle_listings').update(parsed.data).eq('id', existing.id)
    : await supabase.from('vehicle_listings').insert({ ...parsed.data, vehicle_id: vehicleId })
  if (error) return dbError(error, 'Não foi possível salvar o anúncio.')
  refresh(vehicleId)
  return { ok: true, message: existing ? 'Anúncio atualizado.' : 'Anúncio criado.' }
}

/**
 * Pede a publicação no Instagram @rodatrampo. A arte já foi enviada pelo navegador ao Storage
 * (pasta do veículo); a legenda é montada aqui com os valores gravados no banco.
 */
export async function requestListingPostAction(vehicleId: string, imagePath: string): Promise<ActionResult> {
  await requirePermission('vehicles.listing')
  if (!uuid.safeParse(vehicleId).success) return { ok: false, error: 'Veículo inválido.' }
  if (!AD_IMAGE.test(imagePath) || !imagePath.startsWith(`${vehicleId}/anuncios/`)) return { ok: false, error: 'Imagem do anúncio inválida.' }
  const supabase = await createClient()
  const discard = () => supabase.storage.from('vehicles').remove([imagePath])

  const { data: exists } = await supabase.storage.from('vehicles').exists(imagePath)
  if (!exists) return { ok: false, error: 'A imagem não foi encontrada no armazenamento. Tente de novo.' }

  const { data, error: adError } = await supabase.rpc('vehicle_listing_ad', { p_vehicle: vehicleId })
  const ad = data as unknown as ListingAd | null
  if (adError || !ad?.listing_id || !hasTerms(ad)) {
    await discard()
    return adError ? dbError(adError) : { ok: false, error: 'Salve as condições do anúncio antes de pedir a publicação.' }
  }

  const { error } = await supabase.rpc('listing_post_request', { p_listing: ad.listing_id, p_image_path: imagePath, p_caption: buildCaption(ad) })
  if (error) {
    await discard()
    return dbError(error, 'Não foi possível pedir a publicação.')
  }
  refresh(vehicleId)
  return { ok: true, message: 'Pedido enviado. A equipe do Rodatrampo revisa e publica no @rodatrampo.' }
}

export async function cancelListingPostAction(vehicleId: string, postId: string): Promise<ActionResult> {
  await requirePermission('vehicles.listing')
  if (!uuid.safeParse(vehicleId).success || !uuid.safeParse(postId).success) return { ok: false, error: 'Pedido inválido.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('listing_post_cancel', { p_post: postId })
  if (error) return dbError(error, 'Não foi possível cancelar o pedido.')
  refresh(vehicleId)
  return { ok: true, message: 'Pedido cancelado.' }
}
