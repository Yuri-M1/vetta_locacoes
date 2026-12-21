'use client'

import { useEffect, useState } from 'react'
import { BadgeDollarSign, SlidersHorizontal, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ActionDialog, DialogField as Field } from '@/components/common/action-dialog'
import { MaskedInput } from '@/components/forms/masked-input'
import { NativeSelect } from '@/components/forms/native-select'
import { formatBRL, maskMoneyInput, parseBRL, toMoneyInput } from '@/lib/br/money'
import { ADJUSTMENT_KINDS, PAYMENT_METHODS } from '@/lib/labels'
import {
  adjustReceivableAction, lateChargesAction, payReceivableAction, reverseAdjustmentAction, reversePaymentAction, type LateCharges,
} from './actions'

const val = (fd: FormData, k: string) => fd.get(k) ?? ''
const cents = (s: string) => Math.round((parseBRL(s) ?? 0) * 100)

type Props = {
  receivable: { id: string; status: string; balance_amount: number }
  today: string
  defaultMethod: string | null
}

/** Ações da parcela: registrar recebimento e lançar desconto, juros ou multa. */
export function ReceivableActions({ receivable, today, defaultMethod }: Props) {
  const [open, setOpen] = useState<'pay' | 'adjust' | null>(null)
  const canceled = receivable.status === 'cancelado'
  const paid = receivable.status === 'pago'
  if (canceled) return null
  return (
    <div className="flex flex-wrap gap-2">
      {!paid && (
        <Button onClick={() => setOpen('pay')}><BadgeDollarSign /> Registrar recebimento</Button>
      )}
      <Button variant="outline" onClick={() => setOpen('adjust')}><SlidersHorizontal /> Desconto, juros ou multa</Button>
      {open === 'pay' && <PayDialog receivable={receivable} today={today} defaultMethod={defaultMethod} onClose={() => setOpen(null)} />}
      {open === 'adjust' && <AdjustDialog receivableId={receivable.id} today={today} onClose={() => setOpen(null)} />}
    </div>
  )
}

function PayDialog({ receivable, today, defaultMethod, onClose }: Props & { onClose: () => void }) {
  const [paidOn, setPaidOn] = useState(today)
  const [charges, setCharges] = useState<LateCharges | null>(null)
  const [fine, setFine] = useState('')
  const [interest, setInterest] = useState('')
  const [discount, setDiscount] = useState('')
  // null = ainda não editado: usa o valor sugerido.
  const [typedAmount, setTypedAmount] = useState<string | null>(null)

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return
    let active = true
    lateChargesAction(receivable.id, paidOn).then((r) => {
      if (!active || !r.ok || !r.data) return
      setCharges(r.data)
      setFine(r.data.fine ? toMoneyInput(r.data.fine) : '')
      setInterest(r.data.interest ? toMoneyInput(r.data.interest) : '')
    })
    return () => { active = false }
  }, [paidOn, receivable.id])

  // Valor sugerido = saldo + multa + juros - desconto (até a pessoa editar o campo).
  const suggested = Math.max(0, Math.round(Number(receivable.balance_amount) * 100) + cents(fine) + cents(interest) - cents(discount))
  const amount = typedAmount ?? (suggested ? toMoneyInput(suggested / 100) : '')

  const pct = (n: number | null) => (n === null ? null : `${String(n).replace('.', ',')}%`)
  const chargesHint = !charges
    ? undefined
    : charges.days_late <= 0
      ? 'Pagamento em dia: sem juros ou multa.'
      : charges.days_late <= charges.grace_days
        ? `${charges.days_late} dia(s) de atraso, dentro da tolerância de ${charges.grace_days} dia(s): sem juros ou multa.`
      : !charges.contracted
        ? `${charges.days_late} dia(s) de atraso. A locação não tem multa nem juros contratados.`
        : `${charges.days_late} dia(s) de atraso. Contrato: multa ${pct(charges.fine_percent) ?? '—'} e juros ${pct(charges.interest_percent) ?? '—'} ao mês. Valores sugeridos; ajuste se precisar.`

  return (
    <ActionDialog title="Registrar recebimento" submitLabel="Registrar recebimento" onClose={onClose}
      description={`Saldo atual da parcela: ${formatBRL(receivable.balance_amount)}. Recebimentos parciais são permitidos.`}
      action={(fd) => payReceivableAction(receivable.id, {
        paid_on: val(fd, 'paid_on'), amount: val(fd, 'amount'), method: val(fd, 'method'), reference: val(fd, 'reference'),
        notes: val(fd, 'notes'), fine: val(fd, 'fine'), interest: val(fd, 'interest'), discount: val(fd, 'discount'),
        discount_reason: val(fd, 'discount_reason'),
      })}>
      <div className="grid grid-cols-2 gap-3">
        <Field name="paid_on" label="Data do pagamento" required>
          <Input id="paid_on" name="paid_on" type="date" value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} required />
        </Field>
        <Field name="method" label="Forma de pagamento" required>
          <NativeSelect id="method" name="method" defaultValue={defaultMethod ?? ''} required>
            <option value="">Selecione</option>
            {Object.entries(PAYMENT_METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </Field>
      </div>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field name="fine" label="Multa (R$)">
            <MaskedInput mask={maskMoneyInput} id="fine" name="fine" inputMode="decimal" value={fine} onChange={(e) => setFine(e.target.value)} />
          </Field>
          <Field name="interest" label="Juros (R$)">
            <MaskedInput mask={maskMoneyInput} id="interest" name="interest" inputMode="decimal" value={interest} onChange={(e) => setInterest(e.target.value)} />
          </Field>
        </div>
        {chargesHint && <p className="-mt-1 text-xs text-muted-foreground" data-testid="late-hint">{chargesHint}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field name="discount" label="Desconto (R$)">
          <MaskedInput mask={maskMoneyInput} id="discount" name="discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} />
        </Field>
        <Field name="amount" label="Valor recebido (R$)" required>
          <MaskedInput mask={maskMoneyInput} id="amount" name="amount" inputMode="decimal" value={amount}
            onChange={(e) => setTypedAmount(e.target.value)} required />
        </Field>
      </div>
      {cents(discount) > 0 && (
        <Field name="discount_reason" label="Motivo do desconto" required>
          <Input id="discount_reason" name="discount_reason" maxLength={300} required />
        </Field>
      )}
      <Field name="reference" label="Identificação (opcional)" hint="Ex.: ID da transação Pix, número do boleto.">
        <Input id="reference" name="reference" maxLength={120} />
      </Field>
      <Field name="notes" label="Observações"><Textarea id="notes" name="notes" rows={2} maxLength={500} /></Field>
    </ActionDialog>
  )
}

function AdjustDialog({ receivableId, today, onClose }: { receivableId: string; today: string; onClose: () => void }) {
  return (
    <ActionDialog title="Desconto, juros ou multa" submitLabel="Registrar ajuste" onClose={onClose}
      description="O ajuste altera o valor atualizado da parcela e fica registrado com o motivo. Pode ser estornado depois."
      action={(fd) => adjustReceivableAction(receivableId, {
        kind: val(fd, 'kind'), amount: val(fd, 'amount'), reason: val(fd, 'reason'), adjusted_on: val(fd, 'adjusted_on'),
      })}>
      <div className="grid grid-cols-2 gap-3">
        <Field name="kind" label="Tipo" required>
          <NativeSelect id="kind" name="kind" defaultValue="" required>
            <option value="">Selecione</option>
            {Object.entries(ADJUSTMENT_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </NativeSelect>
        </Field>
        <Field name="amount" label="Valor (R$)" required>
          <MaskedInput mask={maskMoneyInput} id="amount" name="amount" inputMode="decimal" required />
        </Field>
      </div>
      <Field name="adjusted_on" label="Data" required>
        <Input id="adjusted_on" name="adjusted_on" type="date" defaultValue={today} max={today} required />
      </Field>
      <Field name="reason" label="Motivo" required><Textarea id="reason" name="reason" rows={2} maxLength={300} required /></Field>
    </ActionDialog>
  )
}

/** Botão de estorno (recebimento ou ajuste), sempre com motivo. */
export function ReverseButton({ kind, id, label }: { kind: 'payment' | 'adjustment'; id: string; label: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" variant="ghost" className="text-negative" onClick={() => setOpen(true)}><Undo2 /> Estornar</Button>
      {open && (
        <ActionDialog destructive title={`Estornar ${label}`} submitLabel="Confirmar estorno" onClose={() => setOpen(false)}
          description={kind === 'payment'
            ? 'O recebimento continua no histórico, marcado como estornado, e o saldo da parcela volta a ficar em aberto. Juros, multa e desconto lançados junto também são estornados.'
            : 'O ajuste continua no histórico, marcado como estornado, e o valor atualizado da parcela é recalculado.'}
          action={(fd) => (kind === 'payment' ? reversePaymentAction : reverseAdjustmentAction)(id, { reason: val(fd, 'reason') })}>
          <Field name="reason" label="Motivo do estorno" required><Textarea id="reason" name="reason" rows={2} maxLength={300} required /></Field>
        </ActionDialog>
      )}
    </>
  )
}
