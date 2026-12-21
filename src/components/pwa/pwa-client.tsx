'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { WifiOff } from 'lucide-react'

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/** Registra o service worker (somente em produção) e avisa quando o aparelho fica sem rede. */
export function PwaClient() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true)

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
      // Sem service worker o app continua funcionando normalmente (só perde a tela offline).
    })
  }, [])

  if (online) return null
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-2 bg-warning px-4 py-2 pt-safe text-center text-sm font-medium text-background">
      <WifiOff className="size-4 shrink-0" aria-hidden />
      Sem conexão. Nada será salvo até a internet voltar.
    </div>
  )
}
