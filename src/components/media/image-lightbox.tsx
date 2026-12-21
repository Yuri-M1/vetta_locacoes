'use client'

/* eslint-disable @next/next/no-img-element -- URLs assinadas temporárias do Storage privado */
import { useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'

export type LightboxImage = { url: string; title: string; subtitle?: string }

type ImageLightboxProps = {
  images: LightboxImage[]
  index: number | null
  onIndexChange: (index: number | null) => void
}

/** Visualização em tela cheia: deslize ou use as setas para navegar. */
export function ImageLightbox({ images, index, onIndexChange }: ImageLightboxProps) {
  const startX = useRef<number | null>(null)
  const open = index !== null && images[index] !== undefined
  const current = open ? images[index] : null

  const go = (delta: number) => {
    if (index === null || images.length < 2) return
    onIndexChange((index + delta + images.length) % images.length)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onIndexChange(null)}>
      <DialogContent
        showCloseButton={false}
        className="flex h-dvh max-h-dvh w-screen max-w-none flex-col gap-0 rounded-none border-0 bg-black/95 p-0 sm:max-w-none"
        onPointerDown={(e) => { startX.current = e.clientX }}
        onPointerUp={(e) => {
          if (startX.current === null) return
          const dx = e.clientX - startX.current
          if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1)
          startX.current = null
        }}
      >
        <div className="flex items-center justify-between gap-2 px-3 pt-safe">
          <div className="min-w-0 py-3">
            <DialogTitle className="truncate text-sm font-semibold text-white">{current?.title}</DialogTitle>
            <DialogDescription className="truncate text-xs text-white/60">
              {current?.subtitle ?? ''}{images.length > 1 && index !== null ? ` · ${index + 1} de ${images.length}` : ''}
            </DialogDescription>
          </div>
          <div className="flex shrink-0 gap-1">
            {current && (
              <a href={current.url} target="_blank" rel="noopener noreferrer" className="flex size-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10" aria-label="Abrir original">
                <ExternalLink className="size-5" />
              </a>
            )}
            <button type="button" onClick={() => onIndexChange(null)} className="flex size-11 items-center justify-center rounded-full text-white hover:bg-white/10" aria-label="Fechar">
              <X className="size-6" />
            </button>
          </div>
        </div>
        <div className="relative flex min-h-0 flex-1 touch-pinch-zoom items-center justify-center p-2">
          {current && <img src={current.url} alt={current.title} className="max-h-full max-w-full select-none object-contain" draggable={false} />}
          {images.length > 1 && (
            <>
              <button type="button" onClick={() => go(-1)} className="absolute left-2 flex size-12 items-center justify-center rounded-full bg-black/40 text-white" aria-label="Anterior">
                <ChevronLeft className="size-7" />
              </button>
              <button type="button" onClick={() => go(1)} className="absolute right-2 flex size-12 items-center justify-center rounded-full bg-black/40 text-white" aria-label="Próxima">
                <ChevronRight className="size-7" />
              </button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
