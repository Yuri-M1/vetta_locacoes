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

export function LogoUploader({ logoUrl }: { logoUrl: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, startTransition] = useTransition()
  const [preview, setPreview] = useState(logoUrl)

  function onFile(file: File | undefined) {
    if (!file) return
    const ext = ACCEPT[file.type as keyof typeof ACCEPT]
    if (!ext) return toast.error('Use PNG, JPG, WEBP ou SVG.')
    if (file.size > MAX_BYTES) return toast.error('O arquivo deve ter no máximo 2 MB.')

    startTransition(async () => {
      const path = `logo/${crypto.randomUUID()}.${ext}`
      const supabase = createClient()
      const { error } = await supabase.storage.from('branding').upload(path, file, { contentType: file.type, upsert: false })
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
        <CardTitle className="text-base font-semibold">Logotipo para documentos</CardTitle>
        <CardDescription>
          Opcional. Sem arquivo enviado, contratos e recibos usam o logotipo oficial da Vetta.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex h-24 w-full items-center justify-center rounded-lg bg-white p-3 sm:w-56">
          <img src={preview ?? '/brand/vetta-logo-claro.svg'} alt="Logotipo atual" className="max-h-full max-w-full object-contain" />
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
