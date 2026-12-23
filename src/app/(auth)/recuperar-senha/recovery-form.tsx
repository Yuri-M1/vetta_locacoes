'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { MailCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/forms/form-field'
import { SubmitButton } from '@/components/forms/submit-button'
import { recoverySchema, type RecoveryInput } from '@/schemas/auth'
import { requestPasswordResetAction } from '@/modules/auth/actions'

export function RecoveryForm() {
  const [pending, startTransition] = useTransition()
  const [sent, setSent] = useState<string | null>(null)
  const form = useForm<RecoveryInput>({ resolver: zodResolver(recoverySchema), defaultValues: { email: '' } })

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await requestPasswordResetAction(values)
      if (result.ok) setSent(result.message ?? '')
      else toast.error(result.error)
    }),
  )

  if (sent) {
    return (
      <div className="grid gap-4 text-center" role="status">
        <MailCheck className="mx-auto size-10 text-signal" aria-hidden />
        <p className="text-sm">{sent}</p>
        <Link href="/login" className="py-2 text-sm text-signal hover:text-signal-light">
          Voltar para o login
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="email" label="E-mail" error={form.formState.errors.email?.message}>
        <Input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" {...form.register('email')} />
      </FormField>
      <SubmitButton pending={pending} pendingLabel="Enviando…" size="lg" className="w-full">
        Enviar link
      </SubmitButton>
      <Link href="/login" className="py-2 text-center text-sm text-signal hover:text-signal-light">
        Voltar para o login
      </Link>
    </form>
  )
}
