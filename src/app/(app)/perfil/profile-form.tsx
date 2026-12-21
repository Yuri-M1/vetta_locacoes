'use client'

import { useTransition } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/forms/form-field'
import { MaskedInput } from '@/components/forms/masked-input'
import { SubmitButton } from '@/components/forms/submit-button'
import { applyFieldErrors } from '@/lib/forms'
import { formatPhone, maskPhone } from '@/lib/br/phone'
import { updateOwnProfileSchema, type UpdateOwnProfileInput } from '@/schemas/users'
import { updateOwnProfileAction } from '@/modules/users/actions'

export function ProfileForm({ fullName, phone }: { fullName: string; phone: string | null }) {
  const [pending, startTransition] = useTransition()
  const form = useForm<UpdateOwnProfileInput, unknown, z.output<typeof updateOwnProfileSchema>>({
    resolver: zodResolver(updateOwnProfileSchema),
    defaultValues: { full_name: fullName, phone: formatPhone(phone) },
  })
  const { errors, isDirty } = form.formState

  const onSubmit = form.handleSubmit(() =>
    startTransition(async () => {
      const values = form.getValues()
      const result = await updateOwnProfileAction(values)
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      form.reset(values)
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <FormField id="full_name" label="Nome completo" required error={errors.full_name?.message}>
        <Input autoComplete="name" {...form.register('full_name')} />
      </FormField>
      <FormField id="phone" label="Celular" error={errors.phone?.message}>
        <MaskedInput mask={maskPhone} type="tel" inputMode="tel" autoComplete="tel-national" {...form.register('phone')} />
      </FormField>
      <SubmitButton pending={pending} disabled={!isDirty} className="w-full sm:w-auto sm:justify-self-start">
        Salvar
      </SubmitButton>
    </form>
  )
}
