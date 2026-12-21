'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { FormField } from '@/components/forms/form-field'
import { PasswordInput } from '@/components/forms/password-input'
import { SubmitButton } from '@/components/forms/submit-button'
import { applyFieldErrors } from '@/lib/forms'
import { newPasswordSchema, type NewPasswordInput } from '@/schemas/auth'
import { updatePasswordAction } from '@/modules/auth/actions'

/** stayOnPage: permanece na tela após salvar (Meu perfil); caso contrário vai para o painel. */
export function NewPasswordForm({ stayOnPage = false }: { stayOnPage?: boolean }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const form = useForm<NewPasswordInput>({ resolver: zodResolver(newPasswordSchema), defaultValues: { password: '', confirm: '' } })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await updatePasswordAction(values)
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      form.reset()
      if (!stayOnPage) router.replace('/dashboard')
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="password" label="Nova senha" error={errors.password?.message}>
        <PasswordInput autoComplete="new-password" {...form.register('password')} />
      </FormField>
      <FormField id="confirm" label="Confirme a nova senha" error={errors.confirm?.message}>
        <PasswordInput autoComplete="new-password" {...form.register('confirm')} />
      </FormField>
      <SubmitButton pending={pending} size="lg" className="w-full">
        Salvar nova senha
      </SubmitButton>
    </form>
  )
}
