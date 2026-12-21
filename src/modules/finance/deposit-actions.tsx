'use client'

import { useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, Scissors, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ActionDialog, DialogField as Field } from '@/components/common/action-dialog'
import { MaskedInput } from '@/components/forms/masked-input'
import { NativeSelect } from '@/components/forms/native-select'
import { formatBRL, maskMoneyInput, toMoneyInput } from '@/lib/br/money'
import { PAYMENT_METHODS } from '@/lib/labels'
import { registerDepositAction, reverseDepositAction } from './actions'

type Kind = 'recebimento' | 'desconto' | 'devolucao'
const TITLES: Record<Kind, string> = {
  recebimento: 'Receber caução',
  desconto: 'Descontar da caução',
  devolucao: 'Devolver caução',
}

/** Recebimento, desconto (retenção) e devolução da caução de uma locação. */
export function DepositActions({ rentalId, toReceive, balance, canReceive, today, defaultMethod }: {
  rentalId: string; toReceive: number; balance: number; canReceive: boolean; today: string; defaultMethod: string | null
}) {
  const [open, setOpen] = useState<Kind | null>(null)
  const suggested = open === 'recebimento' ? toReceive : balance
  return (
    <div className="flex flex-wrap gap-2">
      {canReceive && toReceive > 0 && <Button onClick={() => setOpen('recebimento')}><ArrowDownToLine /> Receber caução</Button>}
      {balance > 0 && <Button variant="outline" onClick={() => setOpen('desconto')}><Scissors /> Descontar</Button>}
      {balance > 0 && <Button variant="outline" onClick={() => setOpen('devolucao')}><ArrowUpFromLine /> Devolver</Button>}
      {open && (
        <ActionDialog title={TITLES[open]} submitLabel="Registrar" onClose={() => setOpen(null)}
          description={open === 'recebimento'
            ? `Falta receber ${formatBRL(toReceive)}. A caução é garantia: não entra como receita.`
            : open === 'desconto'
              ? `Saldo em poder da empresa: ${formatBRL(balance)}. Use para reter valores (avarias, multas, débitos), sempre com justificativa.`
              : `Saldo em poder da empresa: ${formatBRL(balance)}.`}
          action={(fd) => registerDepositAction(rentalId, {
            kind: open, amount: fd.get('amount') ?? '', moved_on: fd.get('moved_on') ?? '', method: fd.get('method') ?? '', reason: fd.get('reason') ?? '',
          })}>
          <div className="grid grid-cols-2 gap-3">
            <Field name="amount" label="Valor (R$)" required>
              <MaskedInput mask={maskMoneyInput} id="amount" name="amount" inputMode="decimal" defaultValue={suggested > 0 ? toMoneyInput(suggested) : ''} required />
            </Field>
            <Field name="moved_on" label="Data" required>
              <Input id="moved_on" name="moved_on" type="date" defaultValue={today} max={today} required />
            </Field>
          </div>
          {open !== 'desconto' && (
            <Field name="method" label="Forma de pagamento" required>
              <NativeSelect id="method" name="method" defaultValue={open === 'recebimento' ? defaultMethod ?? '' : ''} required>
                <option value="">Selecione</option>
                {Object.entries(PAYMENT_METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </NativeSelect>
            </Field>
          )}
          <Field name="reason" label={open === 'desconto' ? 'Justificativa' : 'Observação'} required={open === 'desconto'}>
            <Textarea id="reason" name="reason" rows={2} maxLength={300} required={open === 'desconto'} />
          </Field>
        </ActionDialog>
      )}
    </div>
  )
}

export function ReverseDepositButton({ id, label }: { id: string; label: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" variant="ghost" className="text-negative" onClick={() => setOpen(true)}><Undo2 /> Estornar</Button>
      {open && (
        <ActionDialog destructive title={`Estornar ${label}`} submitLabel="Confirmar estorno" onClose={() => setOpen(false)}
          description="O movimento continua no histórico, marcado como estornado, e o saldo da caução é recalculado."
          action={(fd) => reverseDepositAction(id, { reason: fd.get('reason') ?? '' })}>
          <Field name="reason" label="Motivo do estorno" required><Textarea id="reason" name="reason" rows={2} maxLength={300} required /></Field>
        </ActionDialog>
      )}
    </>
  )
}
