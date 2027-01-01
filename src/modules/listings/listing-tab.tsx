import { getListingTab } from './queries'
import { listingToForm } from './form-values'
import { ListingPanel } from './listing-panel'
import { ListingPosts } from './listing-posts'

/** Aba Anúncio do veículo: condições da locação, arte e publicação no Instagram @rodatrampo. */
export async function ListingTab({ vehicleId, canEdit }: { vehicleId: string; canEdit: boolean }) {
  const data = await getListingTab(vehicleId)
  if (!data) return null
  const hasOpenPost = data.posts.some((p) => p.status === 'pendente' || p.status === 'publicando')
  return (
    <div className="grid gap-5">
      <ListingPanel
        vehicleId={vehicleId}
        ad={data.ad}
        defaults={listingToForm(data.ad)}
        photos={data.photos}
        logoUrl={data.logoUrl}
        canEdit={canEdit}
        hasOpenPost={hasOpenPost}
      />
      <ListingPosts vehicleId={vehicleId} posts={data.posts} canEdit={canEdit} />
    </div>
  )
}
