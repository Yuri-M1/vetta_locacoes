'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { DialogField as Field } from '@/components/common/action-dialog'
import { toMoneyInput } from '@/lib/br/money'
import { formatPhone } from '@/lib/br/phone'
import { updatePlatformSettingsAction } from '@/modules/platform/actions'
import type { PlatformSettings } from '@/modules/platform/queries'

export function PlatformSettingsForm({ settings: s }: { settings: PlatformSettings }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [errors, setErrors] = useState<string[]>([])

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      const r = await updatePlatformSettingsAction(fd)
      if (!r.ok) {
        setErrors(r.fieldErrors ? Object.values(r.fieldErrors).flat().filter((m): m is string => Boolean(m)) : [r.error])
        toast.error(r.error)
        return
      }
      setErrors([])
      toast.success(r.message)
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} noValidate className="grid max-w-2xl gap-4 rounded-xl bg-card p-5 shadow-card ring-1 ring-foreground/10">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field name="price_per_vehicle" label="Preço por veículo/mês (R$)" required hint="Mensalidade = preço × veículos (mínimo 1).">
          <Input id="price_per_vehicle" name="price_per_vehicle" inputMode="decimal" defaultValue={toMoneyInput(s.price_per_vehicle)} required />
        </Field>
        <Field name="trial_days" label="Dias de teste" required hint="Vale para novos cadastros.">
          <Input id="trial_days" name="trial_days" type="number" min={1} max={90} defaultValue={s.trial_days} required />
        </Field>
        <Field name="grace_days" label="Tolerância (dias)" required hint="Após o vencimento pago.">
          <Input id="grace_days" name="grace_days" type="number" min={0} max={30} defaultValue={s.grace_days} required />
        </Field>
      </div>
      <Field name="charge_days_before" label="Antecedência da fatura (dias)" required
        hint="Com a cobrança automática (Asaas), a fatura é gerada e enviada esta quantidade de dias antes do vencimento.">
        <Input id="charge_days_before" name="charge_days_before" type="number" min={1} max={30} defaultValue={s.charge_days_before} required className="max-w-32" />
      </Field>
      <Field name="payment_instructions" label="Instruções de pagamento"
        hint="Aparecem para o administrador da locadora na tela de assinatura quando o pagamento online (Asaas) não está configurado.">
        <Textarea id="payment_instructions" name="payment_instructions" rows={4} maxLength={2000} defaultValue={s.payment_instructions ?? ''} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="contact_email" label="E-mail de contato">
          <Input id="contact_email" name="contact_email" type="email" defaultValue={s.contact_email ?? ''} />
        </Field>
        <Field name="contact_whatsapp" label="WhatsApp de contato">
          <Input id="contact_whatsapp" name="contact_whatsapp" inputMode="tel" defaultValue={s.contact_whatsapp ? formatPhone(s.contact_whatsapp) : ''} />
        </Field>
      </div>
      {errors.length > 0 && (
        <ul role="alert" className="grid gap-1 rounded-lg bg-negative/10 p-3 text-sm text-negative">
          {errors.map((m) => <li key={m}>{m}</li>)}
        </ul>
      )}
      <div><Button type="submit" disabled={pending}>Salvar configurações</Button></div>
    </form>
  )
}
