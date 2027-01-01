import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { VEHICLE_PHOTO_KINDS } from '@/lib/labels'
import type { Database } from '@/types/database'
import type { ListingAd } from './format'

const SIGNED_URL_SECONDS = 3600

export type ListingPhoto = { id: string; label: string; url: string }

export type ListingPostRow = {
  id: string
  status: Database['public']['Enums']['listing_post_status']
  requested_at: string
  requested_by_name: string | null
  reviewed_at: string | null
  review_note: string | null
  permalink: string | null
  published_at: string | null
  image_url: string | null
}

/** Dados da aba Anúncio: condições, fotos do veículo, logotipo da locadora e pedidos de publicação. */
export async function getListingTab(vehicleId: string) {
  const supabase = await createClient()
  const [{ data: ad, error }, { data: photos }, { data: posts }] = await Promise.all([
    supabase.rpc('vehicle_listing_ad', { p_vehicle: vehicleId }),
    supabase.from('vehicle_photos').select('id, kind, caption, storage_path, mime_type')
      .eq('vehicle_id', vehicleId).like('mime_type', 'image/%').order('created_at', { ascending: false }).limit(30),
    supabase.from('listing_posts')
      .select('id, status, requested_at, reviewed_at, review_note, permalink, published_at, image_path, profiles:requested_by(full_name)')
      .eq('vehicle_id', vehicleId).order('requested_at', { ascending: false }).limit(10),
  ])
  if (error) throw error
  if (!ad) return null

  const photoRows = photos ?? []
  const postRows = posts ?? []
  const paths = [...photoRows.map((p) => p.storage_path), ...postRows.map((p) => p.image_path)]
  const urls = new Map<string, string>()
  if (paths.length) {
    const { data: signed } = await supabase.storage.from('vehicles').createSignedUrls(paths, SIGNED_URL_SECONDS)
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl)
  }

  // Frente primeiro: é a foto que costuma funcionar melhor no anúncio.
  const order = Object.keys(VEHICLE_PHOTO_KINDS)
  const listingPhotos: ListingPhoto[] = photoRows
    .filter((p) => urls.has(p.storage_path))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
    .map((p) => ({
      id: p.id,
      label: [VEHICLE_PHOTO_KINDS[p.kind], p.caption].filter(Boolean).join(' — '),
      url: urls.get(p.storage_path)!,
    }))

  const adData = ad as unknown as ListingAd
  const logoUrl = adData.logo_path ? supabase.storage.from('branding').getPublicUrl(adData.logo_path).data.publicUrl : null

  return {
    ad: adData,
    photos: listingPhotos,
    logoUrl,
    posts: postRows.map((p): ListingPostRow => ({
      id: p.id,
      status: p.status,
      requested_at: p.requested_at,
      requested_by_name: (p.profiles as { full_name: string } | null)?.full_name ?? null,
      reviewed_at: p.reviewed_at,
      review_note: p.review_note,
      permalink: p.permalink,
      published_at: p.published_at,
      image_url: urls.get(p.image_path) ?? null,
    })),
  }
}
