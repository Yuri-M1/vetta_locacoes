'use client'

import { useEffect } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div role="alert" className="flex flex-col items-center gap-4 py-16 text-center">
      <AlertTriangle className="size-10 text-warning" aria-hidden />
      <div>
        <h1 className="text-xl">Algo deu errado</h1>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Não foi possível carregar esta tela. Verifique sua conexão e tente novamente.
          {error.digest && <span className="mt-2 block font-mono text-xs">Código: {error.digest}</span>}
        </p>
      </div>
      <Button onClick={reset}>Tentar novamente</Button>
    </div>
  )
}
