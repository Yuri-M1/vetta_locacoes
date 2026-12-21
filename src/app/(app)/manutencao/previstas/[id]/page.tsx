import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/layout/page-header'
import { DetailList } from '@/components/common/detail-list'
import { StatusBadge } from '@/components/common/status-badge'
import { PlannedActions } from '@/components/maintenance/planned-actions'
import { formatDate, formatDateTime, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { MAINTENANCE_KINDS, PAYABLE_STATUS, PLANNED_MAINTENANCE_STATUS } from '@/lib/labels'
import { getPlannedMaintenance } from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Manutenção prevista' }

export default async function PlannedMaintenancePage({ params }: PageProps<'/manutencao/previstas/[id]'>) {
  const profile = await requirePermission('maintenance.manage')
  const { id } = await params
  const p = await getPlannedMaintenance(id)
  if (!p) notFound()
  const today = todayISO()
  const record = p.records.find((r) => r.payment_status !== 'cancelado')
  const late = p.status === 'prevista' && p.planned_date < today

  return (
    <>
      <PageHeader eyebrow={`Manutenção prevista nº ${p.number}`} title={`${p.description} · ${formatPlate(p.vehicle.plate)}`}
        description={`Prevista para ${formatDate(p.planned_date)}${Number(p.estimated_amount) ? ` · estimativa ${formatBRL(p.estimated_amount)}` : ''}`}
        actions={p.status === 'prevista' ? <PlannedActions plannedId={id} canCancel={can(profile.role, 'maintenance.cancel')} /> : undefined} />
      <Card><CardContent className="grid gap-4">
        <div className="flex flex-wrap gap-2">
          <StatusBadge {...PLANNED_MAINTENANCE_STATUS[p.status]} />
          <StatusBadge label={MAINTENANCE_KINDS[p.kind]} tone={p.kind === 'preventiva' ? 'info' : 'warning'} />
          {late && <StatusBadge label="Data prevista já passou" tone="warning" />}
        </div>
        {late && (
          <p className="text-sm text-muted-foreground">
            Enquanto estiver em aberto, a estimativa conta no mês atual da previsão. Registre a realização, ajuste a data ou cancele.
          </p>
        )}
        <DetailList items={[
          { label: 'Veículo', value: <Link href={`/veiculos/${p.vehicle.id}?aba=manutencao`} className="hover:underline"><span className="font-mono">{formatPlate(p.vehicle.plate)}</span> · {p.vehicle.brand} {p.vehicle.model}</Link> },
          { label: 'Categoria', value: p.category.name },
          { label: 'Descrição', value: p.description, wide: true },
          { label: 'Data prevista', value: formatDate(p.planned_date) },
          { label: 'Quilometragem prevista', value: p.planned_km !== null ? `${p.planned_km.toLocaleString('pt-BR')} km (atual ${p.vehicle.odometer_km.toLocaleString('pt-BR')} km)` : null },
          { label: 'Custo estimado', value: Number(p.estimated_amount) ? formatBRL(p.estimated_amount) : null, mono: true },
          { label: 'Oficina / fornecedor', value: p.supplier },
          ...(p.notes ? [{ label: 'Observações', value: p.notes, wide: true }] : []),
          ...(record ? [{
            label: 'Realizada', wide: true,
            value: <Link href={`/manutencao/${record.id}`} className="hover:underline">Manutenção nº {record.number} · {formatDate(record.service_date)} · <span className="font-mono">{formatBRL(record.total_amount)}</span> · {PAYABLE_STATUS[record.payment_status].label}</Link>,
          }] : []),
          ...(p.status === 'cancelada' ? [{ label: 'Cancelada', value: `${p.canceled_at ? formatDateTime(p.canceled_at) : ''}${p.cancel_reason ? ` · ${p.cancel_reason}` : ''}`, wide: true }] : []),
          { label: 'Registrada', value: `${formatDateTime(p.created_at)}${p.author?.full_name ? ` por ${p.author.full_name}` : ''}`, wide: true },
        ]} />
      </CardContent></Card>
    </>
  )
}
