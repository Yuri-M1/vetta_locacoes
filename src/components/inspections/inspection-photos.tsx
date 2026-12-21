'use client'

/* eslint-disable @next/next/no-img-element -- URLs assinadas temporárias do Storage privado */
import { useRouter } from 'next/navigation'
import { useId, useRef, useState, useTransition } from 'react'
import { Camera, CheckCircle2, Circle, ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ImageLightbox, type LightboxImage } from '@/components/media/image-lightbox'
import { createClient } from '@/lib/supabase/client'
import { processFile, UnsupportedFileError } from '@/lib/media/process-file'
import { cn } from '@/lib/utils'
import { deleteInspectionPhotoAction, registerInspectionPhotoAction } from '@/modules/inspections/actions'
import { INSPECTIONS_BUCKET, PHOTO_KINDS, PHOTO_LABELS, type InspectionPhotoKind } from '@/modules/inspections/config'

export type PhotoItem = { id: string; kind: string; caption: string | null; url: string | null; thumbUrl: string | null }

/** Grade de fotos com tela cheia (somente leitura). */
export function PhotoGrid({ photos }: { photos: PhotoItem[] }) {
  const [index, setIndex] = useState<number | null>(null)
  const images: LightboxImage[] = photos.map((p) => ({ url: p.url ?? p.thumbUrl ?? '', title: PHOTO_LABELS[p.kind as InspectionPhotoKind] ?? p.kind, subtitle: p.caption ?? undefined }))
  if (!photos.length) return <p className="text-sm text-muted-foreground">Nenhuma foto.</p>
  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => setIndex(i)} className="group block w-full overflow-hidden rounded-lg bg-secondary text-left ring-1 ring-foreground/10"
              aria-label={`Ampliar foto: ${images[i].title}${p.caption ? ` — ${p.caption}` : ''}`}>
              {p.thumbUrl || p.url
                ? <img src={p.thumbUrl ?? p.url ?? ''} alt="" className="aspect-[4/3] w-full object-cover transition-transform group-hover:scale-[1.02]" loading="lazy" />
                : <span className="flex aspect-[4/3] items-center justify-center text-xs text-muted-foreground">Indisponível</span>}
              <span className="block truncate px-2 py-1.5 text-xs">{images[i].title}{p.caption ? <span className="text-muted-foreground"> · {p.caption}</span> : null}</span>
            </button>
          </li>
        ))}
      </ul>
      <ImageLightbox images={images} index={index} onIndexChange={setIndex} />
    </>
  )
}

/** Captura guiada: um cartão por tipo de foto, com câmera (traseira) ou galeria. */
export function InspectionPhotos({ inspectionId, photos }: { inspectionId: string; photos: PhotoItem[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [lightbox, setLightbox] = useState<number | null>(null)
  const images: LightboxImage[] = photos.map((p) => ({ url: p.url ?? p.thumbUrl ?? '', title: PHOTO_LABELS[p.kind as InspectionPhotoKind] ?? p.kind, subtitle: p.caption ?? undefined }))

  async function upload(kind: InspectionPhotoKind, files: FileList | null, caption: string | null) {
    if (!files?.length) return
    const bucket = createClient().storage.from(INSPECTIONS_BUCKET)
    let sent = 0
    for (const [n, file] of Array.from(files).entries()) {
      setBusy(`${kind}:${files.length > 1 ? `Enviando ${n + 1} de ${files.length}…` : 'Enviando…'}`)
      try {
        if (file.size > 40 * 1024 * 1024) throw new UnsupportedFileError('Foto muito grande (máx. 40 MB antes da compressão).')
        const processed = await processFile(file, false)
        const uuid = crypto.randomUUID()
        const path = `${inspectionId}/${kind}/${uuid}.${processed.extension}`
        const thumbPath = processed.thumb ? `${inspectionId}/${kind}/${uuid}.thumb.jpg` : null
        const { error } = await bucket.upload(path, processed.main, { contentType: processed.mimeType, upsert: false })
        if (error) throw new Error(error.message)
        if (processed.thumb && thumbPath) await bucket.upload(thumbPath, processed.thumb, { contentType: 'image/jpeg', upsert: false })
        const r = await registerInspectionPhotoAction({
          inspectionId, kind, path, thumbPath, mimeType: processed.mimeType, sizeBytes: processed.main.size, sha256: processed.sha256, caption,
        })
        if (!r.ok) throw new UnsupportedFileError(r.error)
        sent++
      } catch (e) {
        toast.error(e instanceof UnsupportedFileError ? e.message : 'Falha no envio da foto. Verifique a conexão e tente novamente.')
      }
    }
    setBusy(null)
    if (sent) {
      toast.success(sent > 1 ? `${sent} fotos enviadas.` : 'Foto enviada.')
      router.refresh()
    }
  }

  const done = new Set(photos.map((p) => p.kind))
  const required = PHOTO_KINDS.filter((k) => k.required)
  const missing = required.filter((k) => !done.has(k.kind)).length

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {missing ? `${required.length - missing} de ${required.length} fotos obrigatórias.` : 'Todas as fotos obrigatórias foram feitas.'} As fotos são compactadas no aparelho e ficam em área privada.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {PHOTO_KINDS.map((slot) => (
          <PhotoSlot key={slot.kind} slot={slot} photos={photos} busy={busy} onUpload={upload}
            onOpen={(id) => setLightbox(photos.findIndex((p) => p.id === id))} />
        ))}
      </ul>
      <ImageLightbox images={images} index={lightbox} onIndexChange={setLightbox} />
    </div>
  )
}

function PhotoSlot({ slot, photos, busy, onUpload, onOpen }: {
  slot: (typeof PHOTO_KINDS)[number]
  photos: PhotoItem[]
  busy: string | null
  onUpload: (kind: InspectionPhotoKind, files: FileList | null, caption: string | null) => Promise<void>
  onOpen: (id: string) => void
}) {
  const router = useRouter()
  const id = useId()
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const [caption, setCaption] = useState('')
  const [removing, startRemoving] = useTransition()
  const mine = photos.filter((p) => p.kind === slot.kind)
  const sending = busy?.startsWith(`${slot.kind}:`) ? busy.slice(slot.kind.length + 1) : null
  const isDamage = slot.kind === 'avaria'

  function remove(photoId: string) {
    startRemoving(async () => {
      const r = await deleteInspectionPhotoAction(photoId)
      if (!r.ok) return void toast.error(r.error)
      toast.success(r.message)
      router.refresh()
    })
  }

  return (
    <li className={cn('grid gap-2 rounded-xl p-3 ring-1', mine.length ? 'bg-card ring-positive/30' : 'bg-card ring-foreground/10')}>
      <div className="flex items-start gap-2">
        {mine.length
          ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-positive" aria-label="Feita" />
          : <Circle className={cn('mt-0.5 size-5 shrink-0', slot.required ? 'text-warning' : 'text-muted-foreground')} aria-label={slot.required ? 'Pendente' : 'Opcional'} />}
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{slot.label}{!slot.required && <span className="font-normal text-muted-foreground"> · se houver</span>}</h3>
          <p className="text-xs text-muted-foreground">{slot.hint}</p>
        </div>
      </div>
      {mine.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {mine.map((p) => (
            <li key={p.id} className="relative">
              <button type="button" onClick={() => onOpen(p.id)} className="block overflow-hidden rounded-md ring-1 ring-foreground/10"
                aria-label={`Ampliar ${slot.label}${p.caption ? `: ${p.caption}` : ''}`}>
                {p.thumbUrl || p.url ? <img src={p.thumbUrl ?? p.url ?? ''} alt="" className="size-20 object-cover" /> : <span className="flex size-20 items-center justify-center text-[10px]">sem prévia</span>}
              </button>
              <button type="button" onClick={() => remove(p.id)} disabled={removing}
                className="absolute -top-2 -right-2 flex size-8 items-center justify-center rounded-full bg-background text-negative ring-1 ring-foreground/20"
                aria-label={`Remover foto ${slot.label}`}>
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {isDamage && (
        <div className="grid gap-1">
          <label htmlFor={`${id}-caption`} className="text-xs font-medium">Descrição da avaria</label>
          <Input id={`${id}-caption`} value={caption} maxLength={200} placeholder="Ex.: risco na porta traseira direita" onChange={(e) => setCaption(e.target.value)} />
        </div>
      )}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label={`Fotografar ${slot.label}`}
        onChange={(e) => { void onUpload(slot.kind, e.target.files, isDamage ? caption || null : null).then(() => setCaption('')); e.target.value = '' }} />
      <input ref={gallery} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label={`Escolher fotos: ${slot.label}`}
        onChange={(e) => { void onUpload(slot.kind, e.target.files, isDamage ? caption || null : null).then(() => setCaption('')); e.target.value = '' }} />
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" size="sm" disabled={Boolean(busy)} onClick={() => camera.current?.click()} aria-label={`Câmera: ${slot.label}`}>
          {sending ? <Loader2 className="animate-spin" /> : <Camera />} {sending ?? 'Câmera'}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => gallery.current?.click()} aria-label={`Galeria: ${slot.label}`}>
          <ImagePlus /> Galeria
        </Button>
      </div>
    </li>
  )
}
