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
import { loginSchema, type LoginInput } from '@/schemas/auth'
import { signInAction } from '@/modules/auth/actions'

export function LoginForm({ next }: { next?: string }) {
  const [pending, startTransition] = useTransition()
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await signInAction(values, next)
      if (result && !result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
      }
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="email" label="E-mail" error={errors.email?.message}>
        <Input type="email" autoComplete="username" inputMode="email" autoCapitalize="none" {...form.register('email')} />
      </FormField>
      <FormField id="password" label="Senha" error={errors.password?.message}>
        <PasswordInput autoComplete="current-password" {...form.register('password')} />
      </FormField>
      <SubmitButton pending={pending} pendingLabel="Entrando…" size="lg" className="mt-2 w-full">
        Entrar
      </SubmitButton>
      <Link href="/recuperar-senha" className="py-2 text-center text-sm text-signal hover:text-signal-light">
        Esqueci minha senha
      </Link>
    </form>
  )
}
