import type { Metadata } from 'next'
import Link from 'next/link'
import { CircleCheck, CircleDashed } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { ListingReviewCard } from '@/components/platform/listing-review-card'
import { instagramConfig } from '@/lib/integrations/instagram'
import { firstParam } from '@/lib/search'
import { getPlatformListingPosts, LISTING_QUEUES, type ListingQueue } from '@/modules/platform/queries'

export const metadata: Metadata = { title: 'Anúncios' }

/** Fila de aprovação dos anúncios das locadoras para o Instagram @rodatrampo. */
export default async function PlatformListingsPage({ searchParams }: PageProps<'/admin/anuncios'>) {
  const sp = await searchParams
  const requested = firstParam(sp.fila)
  const queue: ListingQueue = LISTING_QUEUES.some((q) => q.value === requested) ? (requested as ListingQueue) : 'pendente'
  const posts = await getPlatformListingPosts(queue)
  const instagram = instagramConfig()
  const Icon = instagram ? CircleCheck : CircleDashed

  return (
    <>
      <PageHeader eyebrow="Plataforma" title="Anúncios para o Instagram"
        description="As locadoras montam a arte do veículo e pedem a publicação. Revise a imagem e a legenda antes de publicar no feed do @rodatrampo." />

      <p className="mb-4 flex items-start gap-2 text-sm">
        <Icon className={`mt-0.5 size-4 shrink-0 ${instagram ? 'text-positive' : 'text-muted-foreground'}`} aria-hidden />
        {instagram
          ? <span>Instagram conectado <span className="text-muted-foreground">(conta {instagram.userId}, {instagram.host}).</span></span>
          : <span>Instagram não configurado <span className="text-muted-foreground">— defina INSTAGRAM_ACCESS_TOKEN e INSTAGRAM_USER_ID no servidor (docs/implantacao.md, seção “Instagram @rodatrampo”).</span></span>}
      </p>

      <nav aria-label="Filas de anúncios" className="mb-4 inline-flex flex-wrap rounded-lg bg-secondary p-0.5 text-sm">
        {LISTING_QUEUES.map((q) => (
          <Link key={q.value} href={q.value === 'pendente' ? '/admin/anuncios' : `/admin/anuncios?fila=${q.value}`} aria-current={queue === q.value ? 'page' : undefined}
            className={`inline-flex min-h-9 items-center rounded-md px-3 transition-colors ${queue === q.value ? 'bg-card font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
            {q.label}
          </Link>
        ))}
      </nav>

      {posts.length ? (
        <div className="grid gap-4">
          {posts.map((p) => <ListingReviewCard key={p.id} post={p} instagramReady={Boolean(instagram)} />)}
        </div>
      ) : (
        <p className="rounded-xl bg-card p-6 text-sm text-muted-foreground ring-1 ring-foreground/10">
          {queue === 'pendente' ? 'Nenhum anúncio aguardando aprovação.' : 'Nada por aqui ainda.'}
        </p>
      )}
    </>
  )
}
