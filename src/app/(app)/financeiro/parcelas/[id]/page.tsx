import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FileText, QrCode } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/layout/page-header'
import { DetailList } from '@/components/common/detail-list'
import { StatusBadge } from '@/components/common/status-badge'
import { AmountRow } from '@/components/finance/stat-card'
import { receivableLabel } from '@/components/finance/receivable-list'
import { formatCpf } from '@/lib/br/cpf'
import { formatDate, formatDateTime, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { ADJUSTMENT_KINDS, PAYMENT_METHODS, RECEIVABLE_SITUATION } from '@/lib/labels'
import { formatRentalNumber, receivableSituation } from '@/lib/rentals'
import { getReceivable } from '@/modules/finance/queries'
import { ReceivableActions, ReverseButton } from '@/modules/finance/receivable-actions'
import { getAsaasStatus, getReceivablePix } from '@/modules/asaas/queries'
import { ReceivablePixPanel } from '@/modules/asaas/receivable-pix'

export const metadata: Metadata = { title: 'Parcela' }

const pct = (n: number | null) => (n === null ? 'Não contratado' : `${String(n).replace('.', ',')}%`)

export default async function ReceivablePage({ params }: PageProps<'/financeiro/parcelas/[id]'>) {
  const profile = await requirePermission('finance.view')
  const { id } = await params
  const data = await getReceivable(id)
  if (!data || !data.receivable.rental || !data.receivable.driver || !data.receivable.vehicle) notFound()
  const { receivable: r, payments, adjustments } = data
  const { rental, driver, vehicle } = r
  const today = todayISO()
  const canManage = can(profile.role, 'finance.manage')
  const sit = receivableSituation(r.status, r.due_date, today)
  const surcharges = Number(r.surcharge_amount)
  const extraDiscount = Number(r.extra_discount)
  const open = r.status === 'em_aberto' || r.status === 'parcialmente_pago'
  const [asaas, asaasPix] = canManage && open ? await Promise.all([getAsaasStatus(), getReceivablePix(r.id)]) : [null, null]

  return (
    <>
      <PageHeader
        eyebrow={`Locação ${formatRentalNumber(rental.number)}`}
        title={`${receivableLabel(r)} · vence ${formatDate(r.due_date)}`}
        description={driver.full_name}
        actions={canManage ? (
          <ReceivableActions receivable={{ id: r.id, status: r.status, balance_amount: Number(r.balance_amount) }} today={today} defaultMethod={rental.payment_method}
            edit={{
              rentalId: rental.id,
              label: receivableLabel(r).toLowerCase(),
              dueDate: r.due_date,
              rent: Number(r.principal_amount),
              fee: Number(r.fee_amount),
              discount: Number(r.discount_amount),
              description: r.description,
              amountPaid: Number(r.amount_paid),
              hasActivePayment: payments.some((p) => !p.reversed_at),
              prorated: r.days < r.period_days ? `${r.days} de ${r.period_days} dias` : null,
            }} />
        ) : undefined}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Card><CardContent>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-signal">Valores</h2>
            <StatusBadge {...RECEIVABLE_SITUATION[sit]} />
          </div>
          {(Number(r.fee_amount) > 0 || Number(r.discount_amount) > 0) && (
            <>
              <AmountRow label="Aluguel" value={formatBRL(r.principal_amount)} />
              {Number(r.fee_amount) > 0 && <AmountRow label="Taxas" value={formatBRL(r.fee_amount)} />}
              {Number(r.discount_amount) > 0 && <AmountRow label="Desconto" value={formatBRL(-Number(r.discount_amount))} />}
            </>
          )}
          <AmountRow label="Valor da parcela" value={formatBRL(r.original_amount)} />
          {surcharges > 0 && <AmountRow label="Juros e multa" value={formatBRL(surcharges)} />}
          {extraDiscount > 0 && <AmountRow label="Descontos concedidos" value={formatBRL(-extraDiscount)} />}
          <AmountRow label="Valor atualizado" value={formatBRL(r.updated_amount)} strong />
          <AmountRow label="Recebido" value={formatBRL(r.amount_paid)} />
          <AmountRow label="Saldo" value={r.status === 'cancelado' ? '—' : formatBRL(r.balance_amount)} strong />
          {r.paid_at && r.status === 'pago' && <p className="mt-2 text-xs text-muted-foreground">Quitada em {formatDate(r.paid_at)}.</p>}
          {r.status === 'cancelado' && <p className="mt-2 text-xs text-muted-foreground">Cancelada{r.canceled_reason ? `: ${r.canceled_reason}` : '.'}</p>}
        </CardContent></Card>
        <Card><CardContent>
          <h2 className="mb-3 text-sm font-semibold text-signal">Referência</h2>
          <DetailList items={[
            { label: 'Motorista', value: <Link href={`/motoristas/${driver.id}`} className="text-signal hover:underline">{driver.full_name}</Link> },
            { label: 'CPF', value: formatCpf(driver.cpf), mono: true },
            { label: 'Veículo', value: <Link href={`/veiculos/${vehicle.id}`} className="hover:underline"><span className="font-mono">{formatPlate(vehicle.plate)}</span> · {vehicle.brand} {vehicle.model}</Link> },
            { label: 'Locação', value: <Link href={`/locacoes/${rental.id}?aba=cobrancas`} className="font-mono text-signal hover:underline">{formatRentalNumber(rental.number)}</Link> },
            ...(r.period_start && r.period_end ? [{ label: 'Período', value: `${formatDate(r.period_start)} a ${formatDate(r.period_end)}` }] : []),
            ...(r.description ? [{ label: 'Descrição', value: r.description, wide: true }] : []),
            { label: 'Multa por atraso', value: pct(rental.late_fine_percent) },
            { label: 'Juros de mora', value: rental.late_interest_percent === null ? 'Não contratado' : `${pct(rental.late_interest_percent)} ao mês` },
          ]} />
        </CardContent></Card>
      </div>

      {asaas?.connected && (
        <Card className="mt-4"><CardContent>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-signal"><QrCode className="size-4" aria-hidden /> Pix do Asaas</h2>
          <ReceivablePixPanel receivableId={r.id} initial={asaasPix} />
        </CardContent></Card>
      )}

      <section className="mt-6">
        <h2 className="mb-2 text-base font-semibold">Recebimentos</h2>
        {payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum recebimento registrado.</p>
        ) : (
          <ul className="grid gap-2">
            {payments.map((p) => (
              <li key={p.id} className={`rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 ${p.reversed_at ? 'opacity-70' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      <span className="font-mono">{formatBRL(p.amount)}</span> · {PAYMENT_METHODS[p.method]}
                      {p.reversed_at && <span className="ml-2"><StatusBadge label="Estornado" tone="negative" /></span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Recibo nº <span className="font-mono">{p.receipt_number}</span> · pago em {formatDate(p.paid_on)}
                      {p.author?.full_name ? ` · registrado por ${p.author.full_name}` : ''}
                      {p.reference ? ` · ${p.reference}` : ''}
                    </p>
                    {p.reversed_at && (
                      <p className="mt-1 text-xs text-negative">Estornado em {formatDateTime(p.reversed_at)}{p.reverser?.full_name ? ` por ${p.reverser.full_name}` : ''}: {p.reversal_reason}</p>
                    )}
                    {p.notes && <p className="mt-1 text-xs text-muted-foreground">{p.notes}</p>}
                  </div>
                  <div className="flex items-center gap-1">
                    <Link href={`/financeiro/recebimentos/${p.id}`} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-signal hover:bg-secondary">
                      <FileText className="size-4" aria-hidden /> Recibo
                    </Link>
                    {canManage && !p.reversed_at && <ReverseButton kind="payment" id={p.id} label={`recebimento nº ${p.receipt_number}`} />}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6">
        <h2 className="mb-2 text-base font-semibold">Descontos, juros e multas</h2>
        {adjustments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum ajuste lançado.</p>
        ) : (
          <ul className="grid gap-2">
            {adjustments.map((a) => (
              <li key={a.id} className={`flex flex-wrap items-start justify-between gap-2 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 ${a.reversed_at ? 'opacity-70' : ''}`}>
                <div>
                  <p className="font-semibold">
                    {ADJUSTMENT_KINDS[a.kind]} · <span className="font-mono">{formatBRL(a.kind === 'desconto' ? -Number(a.amount) : a.amount)}</span>
                    {a.reversed_at && <span className="ml-2"><StatusBadge label="Estornado" tone="negative" /></span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(a.adjusted_on)} · {a.reason}
                    {a.payment ? ` · junto ao recibo nº ${a.payment.receipt_number}` : ''}
                    {a.author?.full_name ? ` · ${a.author.full_name}` : ''}
                  </p>
                  {a.reversed_at && <p className="mt-1 text-xs text-negative">Estornado em {formatDateTime(a.reversed_at)}: {a.reversal_reason}</p>}
                </div>
                {canManage && !a.reversed_at && !a.payment_id && <ReverseButton kind="adjustment" id={a.id} label={ADJUSTMENT_KINDS[a.kind].toLowerCase()} />}
              </li>
            ))}
          </ul>
        )}
        {adjustments.some((a) => a.payment_id && !a.reversed_at) && (
          <p className="mt-2 text-xs text-muted-foreground">Ajustes lançados junto a um recebimento são estornados com ele.</p>
        )}
      </section>
    </>
  )
}
