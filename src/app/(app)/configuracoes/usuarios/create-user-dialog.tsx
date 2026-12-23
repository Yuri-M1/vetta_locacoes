'use client'

import { useState, useTransition } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog'
import { FormField } from '@/components/forms/form-field'
import { NativeSelect } from '@/components/forms/native-select'
import { PasswordInput } from '@/components/forms/password-input'
import { SubmitButton } from '@/components/forms/submit-button'
import { applyFieldErrors } from '@/lib/forms'
import { ROLE_DESCRIPTIONS, ROLE_LABELS, type AppRole } from '@/lib/auth/permissions'
import { createUserSchema, type CreateUserInput } from '@/schemas/users'
import { createUserAction } from '@/modules/users/actions'

const DEFAULTS: CreateUserInput = { mode: 'invite', full_name: '', email: '', role: 'operador' }

export function CreateUserDialog() {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const form = useForm<CreateUserInput>({ resolver: zodResolver(createUserSchema), defaultValues: DEFAULTS })
  const mode = useWatch({ control: form.control, name: 'mode' })
  const role = useWatch({ control: form.control, name: 'role' }) as AppRole
  const errors = form.formState.errors as Partial<Record<string, { message?: string }>>

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      const result = await createUserAction(values)
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      form.reset(DEFAULTS)
      setOpen(false)
    }),
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><UserPlus /> Novo usuário</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Novo usuário</DialogTitle>
          <DialogDescription>O acesso é pessoal. Não compartilhe contas entre pessoas.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <FormField id="full_name" label="Nome completo" required error={errors.full_name?.message}>
            <Input autoComplete="off" {...form.register('full_name')} />
          </FormField>
          <FormField id="new_email" label="E-mail" required error={errors.email?.message}>
            <Input type="email" inputMode="email" autoCapitalize="none" autoComplete="off" {...form.register('email')} />
          </FormField>
          <FormField id="role" label="Papel" required error={errors.role?.message} hint={ROLE_DESCRIPTIONS[role]}>
            <NativeSelect {...form.register('role')}>
              {(Object.keys(ROLE_LABELS) as AppRole[]).map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </NativeSelect>
          </FormField>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm">Como o usuário vai definir a senha?</legend>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 has-checked:border-signal">
              <input type="radio" value="invite" className="accent-[var(--rt-signal)]" {...form.register('mode')} />
              <span className="text-sm">Enviar convite por e-mail</span>
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 has-checked:border-signal">
              <input type="radio" value="password" className="accent-[var(--rt-signal)]" {...form.register('mode')} />
              <span className="text-sm">Definir uma senha provisória agora</span>
            </label>
          </fieldset>
          {mode === 'password' && (
            <FormField id="new_password" label="Senha provisória" required error={errors.password?.message} hint="O usuário pode alterá-la em Meu perfil.">
              <PasswordInput autoComplete="new-password" {...form.register('password')} />
            </FormField>
          )}
          <SubmitButton pending={pending} size="lg" className="w-full">
            {mode === 'invite' ? 'Enviar convite' : 'Criar usuário'}
          </SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  )
}
