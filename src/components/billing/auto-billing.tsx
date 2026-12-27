'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { CreditCard, ExternalLink, Loader2, Receipt } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ActionDialog, DialogField as Field } from '@/components/common/action-dialog'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatDocument } from '@/lib/br/cnpj'
import { formatPhone } from '@/lib/br/phone'
import { activateAutoBillingAction, payNowAction } from '@/modules/billing/actions'
import type { Subscription } from '@/lib/auth/session'

type Props = {
  autoBilling: boolean
  openCharge: Subscription['open_charge']
  /** Precisa pagar já (teste encerrado, atraso ou bloqueio). */
  mustPayNow: boolean
  /** Data em que o agendador gera a próxima fatura. */
  nextChargeOn: string
  nextDueOn: string
  prefill: { name: string; document: string; email: string; mobile: string }
}

/** Cobrança automática pelo Asaas na tela de assinatura (administrador da locadora). */
export function AutoBilling(p: Props) {
  const router = useRouter()
  const [dialog, setDialog] = useState(false)
  const [pending, startTransition] = useTransition()

  function payNow() {
    startTransition(async () => {
      const r = await payNowAction()
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      if (r.data?.invoiceUrl) window.location.assign(r.data.invoiceUrl)
      else router.refresh()
    })
  }

  return (
    <div className="grid gap-3 text-sm" data-testid="auto-billing">
      <h2 className="text-base font-semibold">Pagamento</h2>

      {p.openCharge ? (
        <div className={`grid gap-3 rounded-xl p-4 ${p.openCharge.status === 'vencida' ? 'bg-warning/10' : 'bg-secondary/60'}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="flex items-center gap-2 font-medium"><Receipt className="size-4" aria-hidden /> Fatura em aberto</p>
            <p className="font-mono text-lg font-semibold tabular-nums">{formatBRL(p.openCharge.amount)}</p>
          </div>
          <p className="text-muted-foreground">
            {p.openCharge.vehicles} veículo(s) × {formatBRL(p.openCharge.price_per_vehicle)} ·{' '}
            {p.openCharge.status === 'vencida' ? 'venceu em ' : 'vence em '}{formatDate(p.openCharge.due_date)}
          </p>
          {p.openCharge.invoice_url && (
            <Button asChild>
              <a href={p.openCharge.invoice_url} target="_blank" rel="noopener noreferrer">
                <CreditCard aria-hidden /> Pagar com Pix, boleto ou cartão <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </Button>
          )}
          <p className="text-xs text-muted-foreground">
            O pagamento é processado pelo Asaas. Assim que for confirmado, o acesso é liberado automaticamente.
          </p>
        </div>
      ) : p.autoBilling ? (
        <div className="grid gap-3 rounded-xl bg-secondary/60 p-4">
          <p>
            <span className="font-medium">Cobrança automática ativa.</span>{' '}
            <span className="text-muted-foreground">
              A próxima fatura será enviada por e-mail em {formatDate(p.nextChargeOn)}, com vencimento em {formatDate(p.nextDueOn)}.
            </span>
          </p>
          {p.mustPayNow && (
            <Button onClick={payNow} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <CreditCard aria-hidden />} Gerar fatura e pagar agora
            </Button>
          )}
        </div>
      ) : (
        <div className="grid gap-3 rounded-xl bg-secondary/60 p-4">
          <p className="text-muted-foreground">
            Ative a cobrança automática: a fatura chega por e-mail antes de cada vencimento e você paga com Pix, boleto ou cartão.
            O acesso é liberado assim que o pagamento é confirmado.
          </p>
          <Button onClick={() => setDialog(true)}><CreditCard aria-hidden /> Ativar cobrança automática</Button>
        </div>
      )}

      {p.autoBilling && (
        <button type="button" onClick={() => setDialog(true)} className="justify-self-start text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Atualizar dados de cobrança
        </button>
      )}

      {dialog && (
        <ActionDialog title={p.autoBilling ? 'Dados de cobrança' : 'Ativar cobrança automática'}
          submitLabel={p.autoBilling ? 'Salvar' : 'Ativar'} onClose={() => setDialog(false)}
          description="Usados para emitir as faturas no Asaas, nosso processador de pagamentos. O CPF/CNPJ não fica guardado no Rodatrampo."
          action={activateAutoBillingAction}>
          <Field name="name" label="Nome ou razão social" required>
            <Input id="name" name="name" defaultValue={p.prefill.name} maxLength={120} required autoComplete="organization" />
          </Field>
          <Field name="document" label="CPF ou CNPJ" required>
            <Input id="document" name="document" defaultValue={p.prefill.document ? formatDocument(p.prefill.document) : ''} required
              autoComplete="off" />
          </Field>
          <Field name="email" label="E-mail para as faturas" required>
            <Input id="email" name="email" type="email" defaultValue={p.prefill.email} required autoComplete="email" />
          </Field>
          <Field name="mobile" label="Celular (opcional)" hint="Para avisos de vencimento por SMS.">
            <Input id="mobile" name="mobile" inputMode="tel" defaultValue={p.prefill.mobile ? formatPhone(p.prefill.mobile) : ''} autoComplete="tel" />
          </Field>
        </ActionDialog>
      )}
    </div>
  )
}
