'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Ban, CircleDollarSign, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ActionDialog, DialogField as Field } from '@/components/common/action-dialog'
import { NativeSelect } from '@/components/forms/native-select'
import type { ActionResult } from '@/lib/actions'
import { PAYMENT_METHODS } from '@/lib/labels'

type Props = {
  status: 'pendente' | 'pago' | 'cancelado'
  today: string
  editHref?: string
  defaultMethod?: string | null
  what: string
  pay?: (input: { paid_on: FormDataEntryValue; payment_method: FormDataEntryValue }) => Promise<ActionResult>
  cancel?: (input: { reason: FormDataEntryValue }) => Promise<ActionResult>
}

/** Editar, registrar pagamento e cancelar (com motivo) uma conta a pagar: despesa ou manutenção. */
export function PayableActions({ status, today, editHref, defaultMethod, what, pay, cancel }: Props) {
  const [open, setOpen] = useState<'pay' | 'cancel' | null>(null)
  if (status === 'cancelado') return null
  return (
    <div className="flex flex-wrap gap-2">
      {status === 'pendente' && pay && <Button onClick={() => setOpen('pay')}><CircleDollarSign /> Registrar pagamento</Button>}
      {editHref && <Button variant="outline" asChild><Link href={editHref}><Pencil /> Editar</Link></Button>}
      {cancel && <Button variant="outline" className="text-negative" onClick={() => setOpen('cancel')}><Ban /> Cancelar</Button>}
      {open === 'pay' && pay && (
        <ActionDialog title="Registrar pagamento" submitLabel="Registrar pagamento" onClose={() => setOpen(null)}
          action={(fd) => pay({ paid_on: fd.get('paid_on') ?? '', payment_method: fd.get('payment_method') ?? '' })}>
          <Field name="paid_on" label="Data do pagamento" required>
            <Input id="paid_on" name="paid_on" type="date" defaultValue={today} max={today} required />
          </Field>
          <Field name="payment_method" label="Forma de pagamento" required>
            <NativeSelect id="payment_method" name="payment_method" defaultValue={defaultMethod ?? ''} required>
              <option value="">Selecione</option>
              {Object.entries(PAYMENT_METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </NativeSelect>
          </Field>
        </ActionDialog>
      )}
      {open === 'cancel' && cancel && (
        <ActionDialog destructive title={`Cancelar ${what}`} submitLabel="Confirmar cancelamento" onClose={() => setOpen(null)}
          description="O registro continua no histórico, marcado como cancelado, e deixa de contar nos resultados. Não pode ser reaberto."
          action={(fd) => cancel({ reason: fd.get('reason') ?? '' })}>
          <Field name="reason" label="Motivo do cancelamento" required><Textarea id="reason" name="reason" rows={2} maxLength={300} required /></Field>
        </ActionDialog>
      )}
    </div>
  )
}
