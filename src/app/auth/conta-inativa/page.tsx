import type { Metadata } from 'next'
import { ShieldOff } from 'lucide-react'
import { Logo } from '@/components/common/logo'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Acesso desativado' }

export default function InactiveAccountPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo className="h-12" />
      <ShieldOff className="size-10 text-signal" aria-hidden />
      <div>
        <h1 className="text-xl">Acesso desativado</h1>
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">
          Sua conta está desativada. Procure um administrador da sua empresa para reativar o acesso.
        </p>
      </div>
      <form action="/auth/sair" method="post">
        <Button type="submit" variant="outline">Sair</Button>
      </form>
    </main>
  )
}
