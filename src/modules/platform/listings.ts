'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requirePlatformAdmin } from '@/lib/auth/session'
import { dbError, type ActionResult } from '@/lib/actions'
import { InstagramClient, InstagramError, instagramConfig } from '@/lib/integrations/instagram'

const uuid = z.uuid()
const text = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '')
/** Tempo para o Instagram baixar a arte do Storage privado. */
const IMAGE_URL_SECONDS = 3600

function refresh() {
  revalidatePath('/admin/anuncios')
  revalidatePath('/admin')
}

/**
 * Aprova e publica no feed do Instagram @rodatrampo. O banco reserva o pedido (não publica
 * duas vezes ao mesmo tempo) e confere que o veículo continua disponível.
 */
export async function approveListingPostAction(postId: string, fd: FormData): Promise<ActionResult> {
  await requirePlatformAdmin()
  const id = uuid.safeParse(postId)
  if (!id.success) return { ok: false, error: 'Pedido inválido.' }
  const config = instagramConfig()
  if (!config) return { ok: false, error: 'Instagram não configurado (INSTAGRAM_ACCESS_TOKEN e INSTAGRAM_USER_ID no servidor).' }

  const caption = text(fd.get('caption')).trim()
  const supabase = await createClient()
  const { data: claimed, error } = await supabase.rpc('platform_listing_post_claim', { p_post: id.data, p_caption: caption || undefined })
  const post = claimed?.[0]
  if (error || !post) return dbError(error, 'Não foi possível reservar o pedido.')

  const { data: signed } = await createAdminClient().storage.from('vehicles').createSignedUrl(post.image_path, IMAGE_URL_SECONDS)
  let result: { mediaId: string; permalink: string | null } | null = null
  let failure: string | null = null
  if (!signed?.signedUrl) failure = 'A arte não foi encontrada no armazenamento. Recuse o pedido e peça uma nova publicação.'
  else {
    try {
      result = await new InstagramClient(config).publishImage({ imageUrl: signed.signedUrl, caption: post.caption })
    } catch (e) {
      failure = e instanceof InstagramError ? e.message : 'Falha inesperada ao publicar.'
      if (!(e instanceof InstagramError)) console.error('[instagram]', e)
    }
  }

  const { error: resultError } = await supabase.rpc('platform_listing_post_result', {
    p_post: post.id,
    p_media_id: result?.mediaId ?? undefined,
    p_permalink: result?.permalink ?? undefined,
    p_error: failure ?? undefined,
  })
  if (resultError) console.error('[instagram] resultado não registrado', post.id, resultError)
  refresh()
  if (!result) return { ok: false, error: `Não publicado: ${failure}` }
  return { ok: true, message: 'Publicado no Instagram @rodatrampo.' }
}

export async function rejectListingPostAction(postId: string, fd: FormData): Promise<ActionResult> {
  await requirePlatformAdmin()
  const id = uuid.safeParse(postId)
  if (!id.success) return { ok: false, error: 'Pedido inválido.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('platform_listing_post_reject', { p_post: id.data, p_note: text(fd.get('note')) })
  if (error) return dbError(error, 'Não foi possível recusar o pedido.')
  refresh()
  return { ok: true, message: 'Pedido recusado. A locadora vê o motivo na aba Anúncio do veículo.' }
}
