import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/layout/page-header'
import { DetailList } from '@/components/common/detail-list'
import { StatusBadge } from '@/components/common/status-badge'
import { PayableActions } from '@/components/finance/payable-actions'
import { MediaGallery } from '@/components/media/media-gallery'
import { formatDate, formatDateTime, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { EXPENSE_CATEGORIES, EXPENSE_FREQUENCIES, FINANCE_FILE_KINDS, PAYABLE_STATUS, PAYMENT_METHODS } from '@/lib/labels'
import { cancelExpenseAction, payExpenseAction } from '@/modules/finance/actions'
import { getExpense } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Despesa' }

export default async function ExpensePage({ params }: PageProps<'/financeiro/despesas/[id]'>) {
  const profile = await requirePermission('finance.view')
  const { id } = await params
  const e = await getExpense(id)
  if (!e) notFound()
  const canManage = can(profile.role, 'finance.manage')
  const today = todayISO()
  const overdue = e.status === 'pendente' && e.due_date && e.due_date < today

  return (
    <>
      <PageHeader eyebrow={`Despesa nº ${e.number}`} title={e.description} description={`${EXPENSE_CATEGORIES[e.category]} · ${formatBRL(e.amount)}`}
        actions={canManage ? (
          <PayableActions status={e.status} today={today} what="despesa" defaultMethod={e.payment_method}
            editHref={`/financeiro/despesas/${id}/editar`} pay={payExpenseAction.bind(null, id)} cancel={cancelExpenseAction.bind(null, id)} />
        ) : undefined} />
      <Card><CardContent className="grid gap-4">
        <div className="flex flex-wrap gap-2">
          <StatusBadge {...PAYABLE_STATUS[e.status]} />
          {overdue && <StatusBadge label="Vencida" tone="negative" />}
        </div>
        <DetailList items={[
          { label: 'Categoria', value: EXPENSE_CATEGORIES[e.category] },
          ...(e.recurrence ? [{
            label: 'Recorrência',
            value: <Link href={`/financeiro/despesas/recorrentes/${e.recurrence.id}`} className="text-signal hover:underline">{EXPENSE_FREQUENCIES[e.recurrence.frequency]} · nº {e.recurrence.number}</Link>,
          }] : []),
          { label: 'Veículo', value: e.vehicle ? <Link href={`/veiculos/${e.vehicle.id}`} className="hover:underline"><span className="font-mono">{formatPlate(e.vehicle.plate)}</span> · {e.vehicle.brand} {e.vehicle.model}</Link> : 'Operação geral' },
          { label: 'Valor', value: formatBRL(e.amount), mono: true },
          { label: 'Competência', value: formatDate(e.competence_date) },
          { label: 'Vencimento', value: e.due_date ? formatDate(e.due_date) : null },
          { label: 'Fornecedor', value: e.supplier },
          { label: 'Pago em', value: e.paid_on ? formatDate(e.paid_on) : null },
          { label: 'Forma de pagamento', value: e.payment_method ? PAYMENT_METHODS[e.payment_method] : null },
          ...(e.notes ? [{ label: 'Observações', value: e.notes, wide: true }] : []),
          ...(e.status === 'cancelado' ? [{ label: 'Cancelada', value: `${e.canceled_at ? formatDateTime(e.canceled_at) : ''}${e.cancel_reason ? ` · ${e.cancel_reason}` : ''}`, wide: true }] : []),
          { label: 'Registrada', value: `${formatDateTime(e.created_at)}${e.author?.full_name ? ` por ${e.author.full_name}` : ''}`, wide: true },
        ]} />
      </CardContent></Card>
      <section className="mt-6">
        <h2 className="mb-2 text-base font-semibold">Notas fiscais e comprovantes</h2>
        <MediaGallery target="expense_file" parentId={e.id} kinds={FINANCE_FILE_KINDS} canDelete={canManage && e.status !== 'cancelado'} />
      </section>
    </>
  )
}
