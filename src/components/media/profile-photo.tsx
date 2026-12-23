'use client'

/* eslint-disable @next/next/no-img-element -- foto de perfil via URL assinada temporária */
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Camera, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { initials } from '@/lib/initials'
import { uploadErrorMessage, uploadMediaFile } from '@/lib/media/upload'

/**
 * Foto do motorista no cabeçalho, com botão para tirar/escolher uma nova (tipo "Foto de perfil").
 * A versão anterior continua no histórico de documentos.
 */
export function DriverProfilePhoto({ driverId, name, photoUrl }: { driverId: string; name: string; photoUrl: string | null }) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function upload(file: File | undefined) {
    if (!file) return
    setBusy(true)
    try {
      await uploadMediaFile({ target: 'driver_document', parentId: driverId, kind: 'foto_perfil', file })
      toast.success('Foto atualizada.')
      router.refresh()
    } catch (error) {
      toast.error(uploadErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="relative shrink-0">
      <span className="flex size-16 items-center justify-center overflow-hidden rounded-full bg-secondary ring-1 ring-signal/40">
        {photoUrl ? <img src={photoUrl} alt={`Foto de ${name}`} className="size-full object-cover" /> : (
          <span className="font-heading text-lg text-signal">{initials(name)}</span>
        )}
      </span>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="absolute -right-1 -bottom-1 flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-card ring-2 ring-card hover:brightness-110 disabled:opacity-70"
        aria-label={photoUrl ? 'Trocar foto do motorista' : 'Adicionar foto do motorista'}
        title={photoUrl ? 'Trocar foto' : 'Adicionar foto'}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
      </button>
      <input ref={inputRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Foto do motorista"
        onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
    </span>
  )
}
