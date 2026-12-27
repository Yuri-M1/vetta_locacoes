'use client'

import { useState } from 'react'
import { Ban, CircleDollarSign, Pencil, PlayCircle, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ActionDialog, DialogField as Field } from '@/components/common/action-dialog'
import { NativeSelect } from '@/components/forms/native-select'
import { toMoneyInput } from '@/lib/br/money'
import { PAYMENT_METHODS } from '@/schemas/platform'
import {
  recordTenantPaymentAction, reverseTenantPaymentAction, setTenantSuspendedAction, updateTenantAction,
} from '@/modules/platform/actions'

type Props = {
  tenantId: string
  today: string
  name: string
  /** Mensalidade atual (sugestão do valor pago). */
  price: number
  /** Preço por veículo negociado (nulo = padrão). */
  customPrice: number | null
  defaultPrice: number
  trialEndsOn: string
  billingExempt: boolean
  notes: string | null
  suspended: boolean
}

/** Ações da plataforma sobre uma locadora: pagamento, ajustes e suspensão. */
export function TenantActions(p: Props) {
  const [open, setOpen] = useState<'pay' | 'edit' | 'suspend' | 'reactivate' | null>(null)
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => setOpen('pay')}><CircleDollarSign /> Registrar pagamento</Button>
      <Button variant="outline" onClick={() => setOpen('edit')}><Pencil /> Ajustar</Button>
      {p.suspended
        ? <Button variant="outline" onClick={() => setOpen('reactivate')}><PlayCircle /> Reativar</Button>
        : <Button variant="outline" className="text-negative" onClick={() => setOpen('suspend')}><Ban /> Suspender</Button>}

      {open === 'pay' && (
        <ActionDialog title="Registrar pagamento" submitLabel="Registrar pagamento" onClose={() => setOpen(null)}
          description="Libera o acesso até o fim do período pago."
          action={(fd) => recordTenantPaymentAction(p.tenantId, fd)}>
          <Field name="amount" label="Valor pago (R$)" required>
            <Input id="amount" name="amount" inputMode="decimal" defaultValue={toMoneyInput(p.price)} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field name="paid_on" label="Data do pagamento" required>
              <Input id="paid_on" name="paid_on" type="date" defaultValue={p.today} max={p.today} required />
            </Field>
            <Field name="months" label="Meses cobertos" required>
              <Input id="months" name="months" type="number" min={1} max={24} defaultValue={1} required />
            </Field>
          </div>
          <Field name="method" label="Forma de pagamento" required>
            <NativeSelect id="method" name="method" defaultValue="pix" required>
              {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </NativeSelect>
          </Field>
          <Field name="period_start" label="Início do período (opcional)"
            hint="Em branco: continua do último período pago; no teste, começa quando o teste termina; após atraso longo, hoje.">
            <Input id="period_start" name="period_start" type="date" />
          </Field>
          <Field name="notes" label="Observações">
            <Textarea id="notes" name="notes" rows={2} maxLength={1000} />
          </Field>
        </ActionDialog>
      )}

      {open === 'edit' && (
        <ActionDialog title="Ajustar locadora" submitLabel="Salvar" onClose={() => setOpen(null)}
          action={(fd) => updateTenantAction(p.tenantId, fd)}>
          <Field name="name" label="Nome da locadora" required>
            <Input id="name" name="name" defaultValue={p.name} maxLength={120} required />
          </Field>
          <Field name="price_per_vehicle" label="Preço por veículo negociado (R$)" hint={`Em branco: preço padrão (${toMoneyInput(p.defaultPrice)} por veículo).`}>
            <Input id="price_per_vehicle" name="price_per_vehicle" inputMode="decimal" defaultValue={p.customPrice === null ? '' : toMoneyInput(p.customPrice)} />
          </Field>
          <Field name="trial_ends_on" label="Teste gratuito até" required hint="Prorrogue para dar mais dias de teste.">
            <Input id="trial_ends_on" name="trial_ends_on" type="date" defaultValue={p.trialEndsOn} required />
          </Field>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" name="billing_exempt" defaultChecked={p.billingExempt} className="size-5 accent-[var(--rt-signal)]" />
            Isenta de mensalidade (acesso sempre liberado)
          </label>
          <Field name="notes" label="Anotações internas">
            <Textarea id="notes" name="notes" rows={3} maxLength={4000} defaultValue={p.notes ?? ''} />
          </Field>
        </ActionDialog>
      )}

      {open === 'suspend' && (
        <ActionDialog title="Suspender locadora" submitLabel="Suspender" destructive onClose={() => setOpen(null)}
          description="Bloqueia o acesso imediatamente, mesmo com a mensalidade em dia. Os dados são mantidos."
          action={(fd) => setTenantSuspendedAction(p.tenantId, true, fd)}>
          <Field name="reason" label="Motivo (aparece para a locadora)" required>
            <Textarea id="reason" name="reason" rows={2} maxLength={500} required />
          </Field>
        </ActionDialog>
      )}

      {open === 'reactivate' && (
        <ActionDialog title="Reativar locadora" submitLabel="Reativar" onClose={() => setOpen(null)}
          description="O acesso volta a seguir a assinatura (teste, período pago ou isenção)."
          action={(fd) => setTenantSuspendedAction(p.tenantId, false, fd)}>
          <input type="hidden" name="reason" value="" />
        </ActionDialog>
      )}
    </div>
  )
}

export function ReversePaymentButton({ tenantId, paymentId }: { tenantId: string; paymentId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" variant="ghost" className="text-negative" onClick={() => setOpen(true)} aria-label="Estornar pagamento">
        <Undo2 /> Estornar
      </Button>
      {open && (
        <ActionDialog title="Estornar pagamento" submitLabel="Estornar" destructive onClose={() => setOpen(false)}
          description="O período pago volta ao do último pagamento válido."
          action={(fd) => reverseTenantPaymentAction(tenantId, paymentId, fd)}>
          <Field name="reason" label="Motivo" required>
            <Textarea id="reason" name="reason" rows={2} maxLength={500} required />
          </Field>
        </ActionDialog>
      )}
    </>
  )
}
