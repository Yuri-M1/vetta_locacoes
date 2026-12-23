'use client'

/* eslint-disable @next/next/no-img-element -- URLs assinadas temporárias do Storage privado */
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react'
import { AlertCircle, FileText, Loader2, RefreshCw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { formatDateTime } from '@/lib/br/date'
import { formatBytes } from '@/lib/media/process-file'
import { cn } from '@/lib/utils'
import type { MediaItem, MediaTarget } from '@/modules/media/config'
import { deleteMediaAction, listMediaAction } from '@/modules/media/actions'
import { ImageLightbox, type LightboxImage } from './image-lightbox'
import { MediaUploader } from './media-uploader'

type MediaGalleryProps = {
  target: MediaTarget
  parentId: string
  kinds: Record<string, string>
  /** Tipos obrigatórios: aparecem como pendentes enquanto não houver arquivo. */
  required?: string[]
  canDelete: boolean
  withCaption?: boolean
  /** Exibe apenas o arquivo mais recente de cada tipo, com o histórico recolhido. */
  latestPerKind?: boolean
}

export function MediaGallery({ target, parentId, kinds, required = [], canDelete, withCaption, latestPerKind }: MediaGalleryProps) {
  const [items, setItems] = useState<MediaItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState(() => required[0] ?? Object.keys(kinds)[0])
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [toDelete, setToDelete] = useState<MediaItem | null>(null)
  const [showOlder, setShowOlder] = useState(false)
  const [pending, startTransition] = useTransition()

  const load = useCallback(async () => {
    const result = await listMediaAction(target, parentId)
    if (result.ok) {
      setItems(result.data ?? [])
      setError(null)
    } else setError(result.error)
  }, [target, parentId])

  useEffect(() => {
    // Carregamento inicial dos arquivos (URLs assinadas geradas sob demanda).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  const { current, older } = useMemo(() => {
    if (!items) return { current: [], older: [] }
    if (!latestPerKind) return { current: items, older: [] }
    const seen = new Set<string>()
    const cur: MediaItem[] = []
    const old: MediaItem[] = []
    for (const item of items) {
      if (seen.has(item.kind)) old.push(item)
      else {
        seen.add(item.kind)
        cur.push(item)
      }
    }
    const order = Object.keys(kinds)
    cur.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
    return { current: cur, older: old }
  }, [items, latestPerKind, kinds])

  const visible = showOlder ? [...current, ...older] : current
  const images = visible.filter((i) => i.mimeType.startsWith('image/') && i.url)
  const lightboxImages: LightboxImage[] = images.map((i) => ({
    url: i.url!,
    title: kinds[i.kind] ?? i.kind,
    subtitle: [i.caption, formatDateTime(i.createdAt)].filter(Boolean).join(' · '),
  }))
  const missing = required.filter((k) => !items?.some((i) => i.kind === k))

  function confirmDelete() {
    if (!toDelete) return
    startTransition(async () => {
      const result = await deleteMediaAction(target, toDelete.id)
      setToDelete(null)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      await load()
    })
  }

  return (
    <div className="grid gap-4">
      <MediaUploader target={target} parentId={parentId} kinds={kinds} kind={kind} onKindChange={setKind} onUploaded={load} withCaption={withCaption} />

      {missing.length > 0 && items && (
        <div className="rounded-xl bg-warning/10 p-3 ring-1 ring-warning/30" role="status">
          <p className="flex items-center gap-2 text-sm font-semibold text-warning">
            <AlertCircle className="size-4" aria-hidden /> Pendentes
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {missing.map((k) => (
              <button key={k} type="button" onClick={() => setKind(k)} className="min-h-9 rounded-full bg-secondary px-3 text-xs hover:ring-1 hover:ring-signal">
                {kinds[k]}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-negative/10 p-3 text-sm text-negative ring-1 ring-negative/30">
          {error}
          <Button size="sm" variant="outline" onClick={() => void load()}><RefreshCw /> Tentar novamente</Button>
        </div>
      )}

      {!items && !error && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-busy="true" aria-label="Carregando arquivos">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="aspect-[4/3] rounded-xl" />)}
        </div>
      )}

      {items && items.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">Nenhum arquivo enviado ainda.</p>
      )}

      {items && visible.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {visible.map((item) => {
            const isImage = item.mimeType.startsWith('image/')
            const isOlder = older.includes(item)
            return (
              <li key={item.id} className={cn('overflow-hidden rounded-xl bg-secondary ring-1 ring-border', isOlder && 'opacity-70')}>
                {isImage ? (
                  <button
                    type="button"
                    className="block aspect-[4/3] w-full bg-black/30"
                    onClick={() => setLightbox(images.indexOf(item))}
                    aria-label={`Ampliar ${kinds[item.kind] ?? item.kind}`}
                  >
                    {item.thumbUrl || item.url ? (
                      <img src={item.thumbUrl ?? item.url!} alt="" loading="lazy" className="size-full object-cover" />
                    ) : null}
                  </button>
                ) : (
                  <a
                    href={item.url ?? '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 bg-black/30 text-xs text-muted-foreground"
                  >
                    <FileText className="size-9 text-signal" aria-hidden />
                    Abrir PDF
                  </a>
                )}
                <div className="flex items-start gap-1 p-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{kinds[item.kind] ?? item.kind}{isOlder && ' (anterior)'}</p>
                    {item.caption && <p className="truncate text-xs text-foreground/80">{item.caption}</p>}
                    <p className="truncate text-[0.7rem] text-muted-foreground">
                      {formatDateTime(item.createdAt)} · {formatBytes(item.sizeBytes)}
                    </p>
                    {item.uploadedBy && <p className="truncate text-[0.7rem] text-muted-foreground">por {item.uploadedBy}</p>}
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setToDelete(item)}
                      className="-mr-1 flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-negative/15 hover:text-negative"
                      aria-label={`Remover ${kinds[item.kind] ?? item.kind}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {older.length > 0 && (
        <Button type="button" variant="ghost" onClick={() => setShowOlder((v) => !v)} className="justify-self-start">
          {showOlder ? 'Ocultar versões anteriores' : `Mostrar versões anteriores (${older.length})`}
        </Button>
      )}

      <ImageLightbox images={lightboxImages} index={lightbox} onIndexChange={setLightbox} />

      <Dialog open={Boolean(toDelete)} onOpenChange={(o) => !o && setToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remover arquivo?</DialogTitle>
            <DialogDescription>
              {toDelete ? `${kinds[toDelete.kind] ?? toDelete.kind} será removido permanentemente. A remoção fica registrada no histórico.` : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
            <Button variant="destructive" disabled={pending} onClick={confirmDelete}>
              {pending && <Loader2 className="animate-spin" />} Remover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
