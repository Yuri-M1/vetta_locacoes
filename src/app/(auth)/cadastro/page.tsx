import type { Metadata } from 'next'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { SignupForm } from './signup-form'
import { trialManualConfigured } from '@/modules/tenants/trial-manual'

export const metadata: Metadata = {
  title: 'Teste grátis',
  description: 'Crie a conta da sua locadora no Rodatrampo e teste grátis por 7 dias.',
}

export default async function SignupPage() {
  const supabase = await createClient()
  const { data } = await supabase.rpc('platform_public_info')
  const trialDays = Number((data as { trial_days?: number } | null)?.trial_days ?? 7)
  return (
    <section className="rounded-2xl bg-card p-6 shadow-card ring-1 ring-foreground/10">
      <h1 className="text-xl">Crie a conta da sua locadora</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">
        {trialDays} dias grátis com tudo liberado: frota, motoristas, locações, cobranças e contratos.
      </p>
      {trialManualConfigured() && <p className="mb-5 rounded-lg bg-secondary p-3 text-sm">Ao ativar seu teste, você também recebe gratuitamente o Manual do Pequeno Locador no e-mail do cadastro.</p>}
      <SignupForm trialDays={trialDays} />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Já tem conta? <Link href="/login" className="text-signal hover:text-signal-light">Entrar</Link>
      </p>
    </section>
  )
}
