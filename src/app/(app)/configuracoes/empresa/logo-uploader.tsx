'use client'

/* eslint-disable @next/next/no-img-element -- logotipo do Storage, tamanho e domínio variáveis */
import { useRef, useState, useTransition } from 'react'
import { ImageUp, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { createClient } from '@/lib/supabase/client'
import { setCompanyLogoAction } from '@/modules/settings/actions'

const ACCEPT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' } as const
const MAX_BYTES = 2 * 1024 * 1024

/**
 * SVG vira PNG antes do envio: Gmail, Outlook e a maioria dos leitores de e-mail não exibem
 * SVG, e o mesmo arquivo é usado nos e-mails de acesso. Até 1200×600 px, sem distorcer.
 */
async function svgToPng(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('svg'))
      img.src = url
    })
    const w0 = img.naturalWidth || 600
    const h0 = img.naturalHeight || 200
    const scale = Math.min(1200 / w0, 600 / h0, 4)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w0 * scale))
    canvas.height = Math.max(1, Math.round(h0 * scale))
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('png')
    return blob
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function LogoUploader({ logoUrl, tenantId }: { logoUrl: string | null; tenantId: string }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, startTransition] = useTransition()
  const [preview, setPreview] = useState(logoUrl)

  function onFile(file: File | undefined) {
    if (!file) return
    const ext = ACCEPT[file.type as keyof typeof ACCEPT]
    if (!ext) return toast.error('Use PNG, JPG, WEBP ou SVG.')
    if (file.size > MAX_BYTES) return toast.error('O arquivo deve ter no máximo 2 MB.')

    startTransition(async () => {
      let body: Blob = file
      let finalExt: string = ext
      if (ext === 'svg') {
        try {
          body = await svgToPng(file)
          finalExt = 'png'
        } catch {
          toast.error('Não foi possível converter o SVG. Envie o logotipo em PNG ou JPG.')
          return
        }
        if (body.size > MAX_BYTES) {
          toast.error('O logotipo convertido passou de 2 MB. Envie um PNG ou JPG menor.')
          return
        }
      }
      const path = `${tenantId}/logo/${crypto.randomUUID()}.${finalExt}`
      const supabase = createClient()
      const { error } = await supabase.storage.from('branding').upload(path, body, { contentType: finalExt === 'png' && ext === 'svg' ? 'image/png' : file.type, upsert: false })
      if (error) {
        toast.error('Não foi possível enviar o arquivo.')
        return
      }
      const result = await setCompanyLogoAction(path)
      if (!result.ok) {
        await supabase.storage.from('branding').remove([path])
        toast.error(result.error)
        return
      }
      setPreview(supabase.storage.from('branding').getPublicUrl(path).data.publicUrl)
      toast.success(result.message)
    })
  }

  function onRemove() {
    startTransition(async () => {
      const result = await setCompanyLogoAction(null)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setPreview(null)
      toast.success(result.message)
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-semibold">Logotipo do locador</CardTitle>
        <CardDescription>
          Opcional. Usado nos e-mails de convite e de redefinição de senha enviados aos usuários. Sem arquivo enviado, vale o logotipo do Rodatrampo. SVG é convertido para PNG, porque os leitores de e-mail não exibem SVG.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex h-24 w-full items-center justify-center rounded-lg bg-white p-3 sm:w-56">
          <img src={preview ?? '/brand/rodatrampo-logo-claro.svg'} alt="Logotipo atual" className="max-h-full max-w-full object-contain" />
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={Object.keys(ACCEPT).join(',')}
            className="sr-only"
            onChange={(e) => {
              onFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <Button type="button" variant="outline" disabled={pending} onClick={() => inputRef.current?.click()}>
            {pending ? <Loader2 className="animate-spin" /> : <ImageUp />} Enviar logotipo
          </Button>
          {preview && (
            <Button type="button" variant="ghost" disabled={pending} onClick={onRemove} className="text-negative">
              <Trash2 /> Remover
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
