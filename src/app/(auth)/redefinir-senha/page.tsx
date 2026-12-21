import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { NewPasswordForm } from '@/modules/auth/new-password-form'

export const metadata: Metadata = { title: 'Definir nova senha' }

export default async function ResetPasswordPage() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims?.sub) redirect('/recuperar-senha?erro=link-invalido')

  return (
    <section className="rounded-2xl bg-card p-6 shadow-card ring-1 ring-foreground/10">
      <h1 className="text-xl">Definir nova senha</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">
        Mínimo de 8 caracteres, com letras maiúsculas, minúsculas e números.
      </p>
      <NewPasswordForm />
    </section>
  )
}
