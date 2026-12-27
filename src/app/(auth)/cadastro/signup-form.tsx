'use client'

import Link from 'next/link'
import { useTransition } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/forms/form-field'
import { PasswordInput } from '@/components/forms/password-input'
import { SubmitButton } from '@/components/forms/submit-button'
import { applyFieldErrors } from '@/lib/forms'
import { signupSchema, type SignupInput } from '@/schemas/signup'
import { signUpAction } from '@/modules/tenants/signup-actions'

export function SignupForm({ trialDays }: { trialDays: number }) {
  const [pending, startTransition] = useTransition()
  const form = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { company_name: '', full_name: '', email: '', password: '', accept_terms: false, website: '' },
  })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await signUpAction(values)
      if (result && !result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
      }
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="company_name" label="Nome da locadora" error={errors.company_name?.message}>
        <Input autoComplete="organization" placeholder="Ex.: Frota Rápida Locações" {...form.register('company_name')} />
      </FormField>
      <FormField id="full_name" label="Seu nome" error={errors.full_name?.message}>
        <Input autoComplete="name" {...form.register('full_name')} />
      </FormField>
      <FormField id="email" label="E-mail" error={errors.email?.message} hint="Será o seu login.">
        <Input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" {...form.register('email')} />
      </FormField>
      <FormField id="password" label="Senha" error={errors.password?.message}
        hint="Mínimo de 8 caracteres, com maiúscula, minúscula e número.">
        <PasswordInput autoComplete="new-password" {...form.register('password')} />
      </FormField>
      {/* Armadilha para robôs: fora da tela e fora da navegação por teclado. */}
      <div aria-hidden className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor="website">Site</label>
        <input id="website" tabIndex={-1} autoComplete="off" {...form.register('website')} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="accept_terms" className="flex items-start gap-3 text-sm text-foreground/90">
          <input id="accept_terms" type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--rt-signal)]"
            aria-invalid={Boolean(errors.accept_terms) || undefined}
            aria-describedby={errors.accept_terms ? 'accept_terms-error' : undefined}
            {...form.register('accept_terms')} />
          <span>
            Li e aceito os <Link href="/termos" target="_blank" className="text-signal hover:underline">termos de uso</Link> e
            a <Link href="/privacidade" target="_blank" className="text-signal hover:underline">política de privacidade</Link>.
          </span>
        </label>
        {errors.accept_terms && <p id="accept_terms-error" role="alert" className="text-xs text-negative">{errors.accept_terms.message}</p>}
      </div>
      <SubmitButton pending={pending} pendingLabel="Criando sua conta…" size="lg" className="mt-2 w-full">
        Começar {trialDays} dias grátis
      </SubmitButton>
      <p className="text-center text-xs text-muted-foreground">Sem cartão de crédito. Você só paga se decidir continuar.</p>
    </form>
  )
}
