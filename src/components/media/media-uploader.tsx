'use client'

import { useId, useRef, useState } from 'react'
import { Camera, ImagePlus, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/forms/native-select'
import { createClient } from '@/lib/supabase/client'
import { processFile, UnsupportedFileError } from '@/lib/media/process-file'
import { MAX_UPLOAD_BYTES, MEDIA_TARGETS, type MediaTarget } from '@/modules/media/config'
import { registerMediaAction } from '@/modules/media/actions'

type MediaUploaderProps = {
  target: MediaTarget
  parentId: string
  kinds: Record<string, string>
  kind: string
  onKindChange: (kind: string) => void
  onUploaded: () => void
  withCaption?: boolean
}

/** Envio de fotos pela câmera ou galeria (e PDFs, quando aceitos). Compacta no aparelho antes de enviar. */
export function MediaUploader({ target, parentId, kinds, kind, onKindChange, onUploaded, withCaption }: MediaUploaderProps) {
  const cfg = MEDIA_TARGETS[target]
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [caption, setCaption] = useState('')
  const id = useId()

  async function upload(files: FileList | null) {
    if (!files?.length) return
    const supabase = createClient()
    let sent = 0
    for (const [index, file] of Array.from(files).entries()) {
      setBusy(files.length > 1 ? `Enviando ${index + 1} de ${files.length}…` : 'Enviando…')
      try {
        if (file.size > 40 * 1024 * 1024) throw new UnsupportedFileError('Arquivo muito grande (máx. 40 MB antes da compressão).')
        const processed = await processFile(file, cfg.acceptsPdf)
        if (processed.main.size > MAX_UPLOAD_BYTES) throw new UnsupportedFileError('O arquivo final passa de 10 MB.')

        const uuid = crypto.randomUUID()
        const prefix = cfg.pathPrefix(parentId, kind)
        const path = `${prefix}${uuid}.${processed.extension}`
        const thumbPath = processed.thumb ? `${prefix}${uuid}.thumb.jpg` : null

        const bucket = supabase.storage.from(cfg.bucket)
        const { error: upError } = await bucket.upload(path, processed.main, { contentType: processed.mimeType, upsert: false })
        if (upError) throw new Error(upError.message)
        if (processed.thumb && thumbPath) {
          await bucket.upload(thumbPath, processed.thumb, { contentType: 'image/jpeg', upsert: false })
        }

        const result = await registerMediaAction({
          target,
          parentId,
          kind,
          path,
          thumbPath,
          fileName: file.name.slice(0, 255) || null,
          mimeType: processed.mimeType,
          sizeBytes: processed.main.size,
          sha256: processed.sha256,
          caption: withCaption ? caption || null : null,
        })
        if (!result.ok) throw new UnsupportedFileError(result.error)
        sent++
      } catch (error) {
        toast.error(error instanceof UnsupportedFileError ? error.message : 'Falha no envio. Verifique a conexão e tente novamente.')
      }
    }
    setBusy(null)
    if (sent) {
      toast.success(sent > 1 ? `${sent} arquivos enviados.` : 'Arquivo enviado.')
      setCaption('')
      onUploaded()
    }
  }

  const accept = cfg.acceptsPdf ? 'image/*,application/pdf' : 'image/*'

  return (
    <div className="grid gap-3 rounded-xl border border-dashed border-border p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-kind`}>Tipo</Label>
          <NativeSelect id={`${id}-kind`} value={kind} onChange={(e) => onKindChange(e.target.value)} disabled={Boolean(busy)}>
            {Object.entries(kinds).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </NativeSelect>
        </div>
        {withCaption && (
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-caption`}>Legenda (opcional)</Label>
            <Input id={`${id}-caption`} value={caption} maxLength={200} onChange={(e) => setCaption(e.target.value)} disabled={Boolean(busy)} />
          </div>
        )}
      </div>

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1}
        aria-label="Tirar foto" onChange={(e) => { void upload(e.target.files); e.target.value = '' }} />
      <input ref={galleryRef} type="file" accept={accept} multiple className="sr-only" tabIndex={-1}
        aria-label="Escolher arquivo" onChange={(e) => { void upload(e.target.files); e.target.value = '' }} />

      <div className="grid grid-cols-2 gap-2">
        <Button type="button" disabled={Boolean(busy)} onClick={() => cameraRef.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <Camera />} Câmera
        </Button>
        <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => galleryRef.current?.click()}>
          <ImagePlus /> {cfg.acceptsPdf ? 'Galeria/PDF' : 'Galeria'}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {busy ?? 'As fotos são compactadas no aparelho antes do envio. Arquivos ficam em área privada.'}
      </p>
    </div>
  )
}
