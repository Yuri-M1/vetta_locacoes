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
import { MAINTENANCE_FILE_KINDS, MAINTENANCE_KINDS, PAYABLE_STATUS, PAYMENT_METHODS } from '@/lib/labels'
import { formatRentalNumber } from '@/lib/rentals'
import { cancelMaintenanceAction, payMaintenanceAction } from '@/modules/maintenance/records-actions'
import { getMaintenance } from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Manutenção' }

export default async function MaintenanceRecordPage({ params }: PageProps<'/manutencao/[id]'>) {
  const profile = await requirePermission('maintenance.manage')
  const { id } = await params
  const m = await getMaintenance(id)
  if (!m) notFound()
  const today = todayISO()
  const canCancel = can(profile.role, 'maintenance.cancel')
  const overdue = m.payment_status === 'pendente' && m.due_date && m.due_date < today

  return (
    <>
      <PageHeader eyebrow={`Manutenção nº ${m.number}`} title={`${m.category.name} · ${formatPlate(m.vehicle.plate)}`}
        description={`${formatDate(m.service_date)} · ${formatBRL(m.total_amount)}`}
        actions={
          <PayableActions status={m.payment_status} today={today} what="manutenção" defaultMethod={m.payment_method}
            editHref={`/manutencao/${id}/editar`} pay={payMaintenanceAction.bind(null, id)}
            cancel={canCancel ? cancelMaintenanceAction.bind(null, id) : undefined} />
        } />
      <Card><CardContent className="grid gap-4">
        <div className="flex flex-wrap gap-2">
          <StatusBadge label={MAINTENANCE_KINDS[m.kind]} tone={m.kind === 'preventiva' ? 'info' : 'warning'} />
          <StatusBadge {...PAYABLE_STATUS[m.payment_status]} />
          {overdue && <StatusBadge label="Pagamento vencido" tone="negative" />}
        </div>
        <DetailList items={[
          { label: 'Veículo', value: <Link href={`/veiculos/${m.vehicle.id}?aba=manutencao`} className="hover:underline"><span className="font-mono">{formatPlate(m.vehicle.plate)}</span> · {m.vehicle.brand} {m.vehicle.model}</Link> },
          { label: 'Categoria', value: m.category.name },
          { label: 'Descrição', value: m.description, wide: true },
          { label: 'Data do serviço', value: formatDate(m.service_date) },
          { label: 'Quilometragem', value: m.odometer_km !== null ? `${m.odometer_km.toLocaleString('pt-BR')} km` : null },
          { label: 'Oficina / fornecedor', value: m.supplier },
          { label: 'Locação', value: m.rental ? <Link href={`/locacoes/${m.rental.id}`} className="font-mono text-signal hover:underline">{formatRentalNumber(m.rental.number)}</Link> : null },
          { label: 'Mão de obra', value: formatBRL(m.labor_amount), mono: true },
          { label: 'Peças', value: formatBRL(m.parts_amount), mono: true },
          { label: 'Total', value: formatBRL(m.total_amount), mono: true },
          { label: 'Forma de pagamento', value: m.payment_method ? PAYMENT_METHODS[m.payment_method] : null },
          { label: m.payment_status === 'pago' ? 'Pago em' : 'Vencimento', value: m.payment_status === 'pago' ? formatDate(m.paid_on) : m.due_date ? formatDate(m.due_date) : null },
          ...(m.notes ? [{ label: 'Observações', value: m.notes, wide: true }] : []),
          ...(m.payment_status === 'cancelado' ? [{ label: 'Cancelada', value: `${m.canceled_at ? formatDateTime(m.canceled_at) : ''}${m.cancel_reason ? ` · ${m.cancel_reason}` : ''}`, wide: true }] : []),
          { label: 'Registrada', value: `${formatDateTime(m.created_at)}${m.author?.full_name ? ` por ${m.author.full_name}` : ''}`, wide: true },
        ]} />
      </CardContent></Card>
      <section className="mt-6">
        <h2 className="mb-2 text-base font-semibold">Fotos, notas fiscais e comprovantes</h2>
        <MediaGallery target="maintenance_file" parentId={m.id} kinds={MAINTENANCE_FILE_KINDS} canDelete={canCancel && m.payment_status !== 'cancelado'} />
      </section>
    </>
  )
}
