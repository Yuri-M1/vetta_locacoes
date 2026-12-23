import type { Metadata } from 'next'
import Link from 'next/link'
import { Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Acesso restrito' }

export default function NoPermissionPage() {
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <Lock className="size-10 text-signal" aria-hidden />
      <div>
        <h1 className="text-xl">Acesso restrito</h1>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Seu perfil não tem permissão para acessar esta área. Se precisar, fale com um administrador.
        </p>
      </div>
      <Button asChild variant="outline">
        <Link href="/dashboard">Voltar ao painel</Link>
      </Button>
    </div>
  )
}
