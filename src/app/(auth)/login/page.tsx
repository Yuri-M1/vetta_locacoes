import type { Metadata } from 'next'
import Link from 'next/link'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Entrar' }

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const params = await searchParams
  const next = typeof params.next === 'string' ? params.next : undefined
  return (
    <section className="rounded-2xl bg-card p-6 shadow-card ring-1 ring-foreground/10">
      <h1 className="text-xl">Acesse sua conta</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">Use o e-mail e a senha da sua conta.</p>
      <LoginForm next={next} />
      <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        Ainda não usa o Rodatrampo? <Link href="/cadastro" className="text-signal hover:text-signal-light">Teste grátis por 7 dias</Link>
      </p>
    </section>
  )
}
