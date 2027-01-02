'use client'

/* eslint-disable @next/next/no-img-element -- arte via URL assinada temporária */
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { ExternalLink, Loader2, Send, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { ActionDialog, DialogField } from '@/components/common/action-dialog'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDateTime } from '@/lib/br/date'
import { COST_RESPONSIBILITY, LISTING_POST_STATUS, VEHICLE_STATUS } from '@/lib/labels'
import { formatAdMoney, yearLabel, type ListingAd } from '@/modules/listings/format'
import { approveListingPostAction, rejectListingPostAction } from '@/modules/platform/listings'
import type { PlatformListingPost } from '@/modules/platform/queries'
import { SignupLink } from '@/modules/driver-leads/signup-link'

export function ListingReviewCard({ post, instagramReady }: { post: PlatformListingPost; instagramReady: boolean }) {
  const router = useRouter()
  const [publishing, start] = useTransition()
  const [rejecting, setRejecting] = useState(false)
  const s = post.snapshot as unknown as Partial<ListingAd>
  const open = post.status === 'pendente' || post.status === 'falhou'
  const stuck = post.status === 'publicando'
  const vehicleOk = post.vehicle_status === 'disponivel'
  const title = [s.brand, s.model, s.version].filter(Boolean).join(' ')

  function approve(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    start(async () => {
      const r = await approveListingPostAction(post.id, fd)
      if (r.ok) toast.success(r.message)
      else toast.error(r.error)
      router.refresh()
    })
  }

  return (
    <article className="grid gap-4 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 md:grid-cols-[240px_minmax(0,1fr)]" data-testid="listing-review">
      {post.image_url
        ? <a href={post.image_url} target="_blank" rel="noopener noreferrer" className="block"><img src={post.image_url} alt={`Arte do anúncio de ${title}`} className="aspect-[4/5] w-full rounded-lg object-cover ring-1 ring-border" /></a>
        : <div className="flex aspect-[4/5] items-center justify-center rounded-lg bg-secondary text-xs text-muted-foreground">Arte indisponível</div>}
      <div className="grid min-w-0 content-start gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-mono text-[0.68rem] tracking-[0.2em] text-signal uppercase">{post.tenant_name}</p>
            <h2 className="text-lg leading-tight break-words">{title} {s.manufacture_year && s.model_year ? yearLabel(s.manufacture_year, s.model_year) : ''}</h2>
            <p className="text-xs text-muted-foreground">
              Pedido em {formatDateTime(post.requested_at)}{post.requested_by_name ? ` por ${post.requested_by_name}` : ''}
              {post.attempts > 0 ? ` · ${post.attempts} tentativa(s)` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <StatusBadge {...LISTING_POST_STATUS[post.status]} />
            {post.vehicle_status && !vehicleOk && open && <StatusBadge label={`Veículo ${VEHICLE_STATUS[post.vehicle_status].label.toLowerCase()}`} tone="warning" />}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Semana</dt><dd className="font-mono">{s.weekly_price != null ? formatAdMoney(s.weekly_price) : '—'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Caução</dt><dd className="font-mono">
            {s.deposit_amount ? `${formatAdMoney(s.deposit_amount)}${(s.deposit_installments ?? 1) > 1 ? ` em ${s.deposit_installments}x` : ''}` : 'Sem caução'}
          </dd></div>
          <div><dt className="text-xs text-muted-foreground">Manutenção</dt><dd>{s.maintenance_by ? COST_RESPONSIBILITY[s.maintenance_by] : '—'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Seguro</dt><dd>{s.insurance_by ? COST_RESPONSIBILITY[s.insurance_by] : '—'}</dd></div>
        </dl>

        {s.public_code && (
          <div className="grid gap-1">
            <p className="text-xs text-muted-foreground">Link “Cadastre-se” (botão do anúncio pago)</p>
            <SignupLink code={s.public_code} compact />
          </div>
        )}

        {post.error && <p role="alert" className="rounded-lg bg-warning/10 p-2 text-sm text-warning">Última tentativa: {post.error}</p>}
        {post.review_note && <p className="text-sm"><span className="text-muted-foreground">Motivo da recusa:</span> {post.review_note}</p>}

        {open ? (
          <form onSubmit={approve} className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`caption-${post.id}`}>Legenda da publicação</Label>
              <Textarea id={`caption-${post.id}`} name="caption" rows={9} maxLength={2200} defaultValue={post.caption} className="font-mono text-xs" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={publishing || !instagramReady || !vehicleOk}>
                {publishing ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} Aprovar e publicar
              </Button>
              <Button type="button" variant="outline" onClick={() => setRejecting(true)} disabled={publishing}><X aria-hidden /> Recusar</Button>
            </div>
            {!vehicleOk && <p className="text-xs text-muted-foreground">O veículo não está mais disponível: recuse o pedido.</p>}
          </form>
        ) : stuck ? (
          <p className="text-sm text-muted-foreground">Publicação em andamento. Se ficar parada por mais de 10 minutos, confira o perfil @rodatrampo antes de tentar de novo.</p>
        ) : (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Legenda</summary>
            <pre className="mt-2 whitespace-pre-wrap font-mono text-xs">{post.caption}</pre>
          </details>
        )}
        {post.permalink && (
          <Button asChild size="sm" variant="outline" className="w-fit">
            <a href={post.permalink} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden /> Ver no Instagram</a>
          </Button>
        )}
      </div>

      {rejecting && (
        <ActionDialog title="Recusar publicação" description="A locadora vê o motivo na aba Anúncio do veículo e pode pedir de novo."
          submitLabel="Recusar" destructive onClose={() => setRejecting(false)} action={(fd) => rejectListingPostAction(post.id, fd)}>
          <DialogField name="note" label="Motivo" required>
            <Textarea id="note" name="note" rows={3} maxLength={500} placeholder="Ex.: foto escura, valor incoerente, veículo já locado." />
          </DialogField>
        </ActionDialog>
      )}
    </article>
  )
}
