import type { Metadata } from 'next'
import { WifiOff } from 'lucide-react'

export const metadata: Metadata = { title: 'Sem conexão' }
export const dynamic = 'force-static'

/** Página pública e estática exibida pelo service worker quando não há rede. Não contém dados. */
export default function OfflinePage() {
  return (
    <div className="grid gap-4 rounded-2xl bg-card p-6 text-center shadow-card ring-1 ring-foreground/10">
      <WifiOff className="mx-auto size-8 text-signal" aria-hidden />
      <h1 className="text-xl">Você está sem conexão</h1>
      <p className="text-sm text-muted-foreground">
        Por segurança, o aplicativo não guarda dados de motoristas, locações ou financeiro no aparelho.
        Assim que a internet voltar, tente novamente.
      </p>
      <a href="/dashboard" className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
        Tentar novamente
      </a>
    </div>
  )
}
