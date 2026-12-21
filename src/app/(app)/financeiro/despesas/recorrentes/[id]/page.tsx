import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/layout/page-header'
import { DetailList } from '@/components/common/detail-list'
import { StatusBadge } from '@/components/common/status-badge'
import { RecurrenceActions } from '@/components/finance/recurrence-actions'
import { formatDate, formatDateTime, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { EXPENSE_CATEGORIES, EXPENSE_FREQUENCIES, PAYABLE_STATUS, PAYMENT_METHODS } from '@/lib/labels'
import { getRecurrence } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Despesa recorrente' }

export default async function RecurrencePage({ params }: PageProps<'/financeiro/despesas/recorrentes/[id]'>) {
  const profile = await requirePermission('finance.view')
  const { id } = await params
  const data = await getRecurrence(id)
  if (!data) notFound()
  const { recurrence: r, occurrences } = data
  const today = todayISO()
  const active = !r.end_date || r.end_date >= today
  const live = occurrences.filter((o) => o.status !== 'cancelado')
  const paid = live.filter((o) => o.status === 'pago')
  const pending = live.filter((o) => o.status === 'pendente')
  const sum = (list: typeof live) => list.reduce((s, o) => s + Math.round(Number(o.amount) * 100), 0) / 100
  const overdue = pending.filter((o) => (o.due_date ?? o.competence_date) < today)
  // O término não pode ser antes do último lançamento já pago.
  const lastPaid = paid.at(-1)?.competence_date
  const minEnd = lastPaid && lastPaid > r.start_date ? lastPaid : r.start_date

  return (
    <>
      <PageHeader eyebrow={`Despesa recorrente nº ${r.number}`} title={r.description}
        description={`${EXPENSE_CATEGORIES[r.category]} · ${formatBRL(r.amount)} ${r.frequency === 'semanal' ? 'por semana' : 'por mês'}`}
        actions={can(profile.role, 'finance.manage') ? <RecurrenceActions id={r.id} active={active} today={today} minEnd={minEnd} /> : undefined} />
      <Card><CardContent className="grid gap-4">
        <div className="flex flex-wrap gap-2">
          {active ? <StatusBadge label="Ativa" tone="positive" /> : <StatusBadge label={`Encerrada em ${formatDate(r.end_date)}`} tone="neutral" />}
          {overdue.length > 0 && <StatusBadge label={`${overdue.length} vencida(s)`} tone="negative" />}
        </div>
        <DetailList items={[
          { label: 'Categoria', value: EXPENSE_CATEGORIES[r.category] },
          { label: 'Veículo', value: r.vehicle ? <Link href={`/veiculos/${r.vehicle.id}?aba=manutencao`} className="hover:underline"><span className="font-mono">{formatPlate(r.vehicle.plate)}</span> · {r.vehicle.brand} {r.vehicle.model}</Link> : 'Operação geral' },
          { label: 'Valor', value: formatBRL(r.amount), mono: true },
          { label: 'Repetição', value: EXPENSE_FREQUENCIES[r.frequency] },
          { label: 'Primeiro lançamento', value: formatDate(r.start_date) },
          { label: 'Término', value: r.end_date ? formatDate(r.end_date) : 'Sem término' },
          { label: 'Fornecedor', value: r.supplier },
          { label: 'Forma de pagamento', value: r.payment_method ? PAYMENT_METHODS[r.payment_method] : null },
          { label: 'Pago até agora', value: `${formatBRL(sum(paid))} (${paid.length})`, mono: true },
          { label: 'A pagar (lançamentos gerados)', value: `${formatBRL(sum(pending))} (${pending.length})`, mono: true },
          ...(r.notes ? [{ label: 'Observações', value: r.notes, wide: true }] : []),
          { label: 'Criada', value: `${formatDateTime(r.created_at)}${r.author?.full_name ? ` por ${r.author.full_name}` : ''}`, wide: true },
        ]} />
      </CardContent></Card>

      <section className="mt-6">
        <h2 className="mb-1 text-base font-semibold">Lançamentos</h2>
        <p className="mb-3 text-xs text-muted-foreground">Gerados automaticamente até 12 meses à frente. Toque em um lançamento para registrar o pagamento, ajustar o valor ou cancelá-lo.</p>
        {occurrences.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum lançamento.</p>
        ) : (
          <ul className="grid gap-2">
            {occurrences.map((o) => {
              const late = o.status === 'pendente' && (o.due_date ?? o.competence_date) < today
              return (
                <li key={o.id}>
                  <Link href={`/financeiro/despesas/${o.id}`}
                    className={`flex items-center gap-3 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50 ${o.status === 'cancelado' ? 'opacity-60' : ''}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{formatDate(o.competence_date)}</span>
                      {o.status === 'pago' && o.paid_on && <span className="block text-xs text-muted-foreground">pago em {formatDate(o.paid_on)}</span>}
                    </span>
                    <span className="text-right">
                      <span className={`block font-mono text-sm ${o.status === 'cancelado' ? 'line-through' : ''}`}>{formatBRL(o.amount)}</span>
                      {late ? <StatusBadge label="Vencida" tone="negative" /> : <StatusBadge {...PAYABLE_STATUS[o.status]} />}
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}
