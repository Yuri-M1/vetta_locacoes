'use client'

/* eslint-disable @next/next/no-img-element -- arte via URL assinada temporária */
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { ExternalLink, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDateTime } from '@/lib/br/date'
import { LISTING_POST_STATUS } from '@/lib/labels'
import { cancelListingPostAction } from './actions'
import type { ListingPostRow } from './queries'

function CancelButton({ vehicleId, postId }: { vehicleId: string; postId: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <Button type="button" size="sm" variant="outline" disabled={pending}
      onClick={() => start(async () => {
        const r = await cancelListingPostAction(vehicleId, postId)
        if (!r.ok) { toast.error(r.error); return }
        toast.success(r.message)
        router.refresh()
      })}>
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <X aria-hidden />} Cancelar pedido
    </Button>
  )
}

/** Pedidos de publicação no Instagram @rodatrampo (mais recentes primeiro). */
export function ListingPosts({ vehicleId, posts, canEdit }: { vehicleId: string; posts: ListingPostRow[]; canEdit: boolean }) {
  if (!posts.length) return null
  return (
    <section className="grid gap-3" aria-labelledby="listing-posts-title">
      <h2 id="listing-posts-title" className="text-sm font-semibold text-signal">Publicações no Instagram</h2>
      <ul className="grid gap-2">
        {posts.map((p) => (
          <li key={p.id} className="flex gap-3 rounded-lg bg-card p-3 ring-1 ring-border" data-testid="listing-post">
            {p.image_url
              ? <img src={p.image_url} alt="Arte enviada" className="h-20 w-16 shrink-0 rounded object-cover ring-1 ring-border" />
              : <span className="h-20 w-16 shrink-0 rounded bg-secondary" aria-hidden />}
            <div className="grid min-w-0 flex-1 content-start gap-1 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge {...LISTING_POST_STATUS[p.status]} />
                <span className="text-xs text-muted-foreground">
                  Pedido em {formatDateTime(p.requested_at)}{p.requested_by_name ? ` por ${p.requested_by_name}` : ''}
                </span>
              </div>
              {p.status === 'publicada' && p.published_at && (
                <p className="text-xs text-muted-foreground">Publicada em {formatDateTime(p.published_at)}</p>
              )}
              {p.status === 'recusada' && p.review_note && (
                <p className="text-sm"><span className="text-muted-foreground">Motivo da recusa:</span> {p.review_note}</p>
              )}
              {(p.status === 'falhou' || p.status === 'publicando') && (
                <p className="text-xs text-muted-foreground">A equipe do Rodatrampo está cuidando da publicação.</p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {p.permalink && (
                  <Button asChild size="sm" variant="outline">
                    <a href={p.permalink} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden /> Ver no Instagram</a>
                  </Button>
                )}
                {canEdit && p.status === 'pendente' && <CancelButton vehicleId={vehicleId} postId={p.id} />}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
