import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeftRight, CheckCircle2, Download, FileText, XCircle } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { DetailList } from '@/components/common/detail-list'
import { StatusBadge } from '@/components/common/status-badge'
import { CancelInspectionButton } from '@/components/inspections/inspection-actions'
import { InspectionEditor } from '@/components/inspections/inspection-editor'
import { InspectionPhotos, PhotoGrid } from '@/components/inspections/inspection-photos'
import { formatDateTime } from '@/lib/br/date'
import { formatPlate } from '@/lib/br/vehicle'
import { CONTRACT_STATUS } from '@/lib/labels'
import { formatRentalNumber } from '@/lib/rentals'
import { formatContractNumber } from '@/modules/contracts/template'
import {
  ACCESSORIES, CHECKLIST_ITEMS, CONDITIONS, INSPECTION_KINDS, INSPECTION_STATUS, formatInspectionNumber, fuelLabel,
} from '@/modules/inspections/config'
import { getInspection, getInspectionPair } from '@/modules/inspections/queries'
import { isoToLocalDateTime, maxInspectionDateTime } from '@/schemas/inspections'

export const metadata: Metadata = { title: 'Vistoria' }

const km = new Intl.NumberFormat('pt-BR')

export default async function InspectionPage({ params }: PageProps<'/vistorias/[id]'>) {
  const profile = await requirePermission('rentals.manage')
  const { id } = await params
  const i = await getInspection(id)
  if (!i) notFound()

  const draft = i.status === 'rascunho'
  const number = formatInspectionNumber(i.number)
  const [pair, deliveryOdometer] = await Promise.all([
    i.status === 'concluida' ? getInspectionPair(i.rental_id, i.vehicle_id) : Promise.resolve(null),
    draft && i.kind === 'devolucao'
      ? createClient().then((s) => s.from('inspections').select('odometer_km').eq('rental_id', i.rental_id).eq('vehicle_id', i.vehicle_id)
          .eq('kind', 'entrega').eq('status', 'concluida').maybeSingle()).then(({ data }) => data?.odometer_km ?? null)
      : Promise.resolve(null),
  ])
  const canCancel = i.status !== 'cancelada' && (draft || can(profile.role, 'inspections.cancel'))
  const photos = i.photos.map((p) => ({ id: p.id, kind: p.kind, caption: p.caption, url: p.url, thumbUrl: p.thumbUrl }))

  return (
    <>
      <PageHeader
        eyebrow={`Vistoria ${number}`}
        title={`${INSPECTION_KINDS[i.kind]} · ${i.driver.full_name}`}
        description={`${i.vehicle.brand} ${i.vehicle.model} · ${formatPlate(i.vehicle.plate)} · ${formatRentalNumber(i.rental.number)}`}
        actions={
          <>
            <Button asChild variant={draft ? 'outline' : 'default'}>
              <a href={`/vistorias/${i.id}/pdf`} target="_blank" rel="noopener noreferrer"><FileText /> {draft ? 'Prévia do PDF' : 'Relatório PDF'}</a>
            </Button>
            {!draft && (
              <Button asChild variant="outline"><a href={`/vistorias/${i.id}/pdf?download=1`}><Download /> Baixar</a></Button>
            )}
            {pair?.delivery && pair.ret && (
              <Button asChild variant="outline">
                <Link href={`/vistorias/comparar?entrega=${pair.delivery}&devolucao=${pair.ret}`}><ArrowLeftRight /> Comparar entrega × devolução</Link>
              </Button>
            )}
            {canCancel && <CancelInspectionButton id={i.id} finished={i.status === 'concluida'} />}
          </>
        }
      />

      <Card className="mb-5">
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge {...INSPECTION_STATUS[i.status]} />
            {i.status === 'concluida' && i.finished_at && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <CheckCircle2 className="size-3.5 text-positive" aria-hidden /> Concluída em {formatDateTime(i.finished_at)}{i.finisher?.full_name ? ` por ${i.finisher.full_name}` : ''}
              </span>
            )}
            {i.status === 'cancelada' && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <XCircle className="size-3.5" aria-hidden /> Cancelada em {i.canceled_at ? formatDateTime(i.canceled_at) : '—'}{i.canceler?.full_name ? ` por ${i.canceler.full_name}` : ''}: {i.cancel_reason}
              </span>
            )}
          </div>
          <DetailList items={[
            { label: 'Locação', value: <Link href={`/locacoes/${i.rental.id}?aba=vistorias`} className="text-signal hover:underline">{formatRentalNumber(i.rental.number)}</Link> },
            { label: 'Contrato', value: i.contract ? <Link href={`/locacoes/${i.rental.id}?aba=contrato`} className="text-signal hover:underline">{formatContractNumber(i.contract.number)} · {CONTRACT_STATUS[i.contract.status].label}</Link> : 'Ainda não gerado' },
            { label: 'Motorista', value: <Link href={`/motoristas/${i.driver.id}`} className="text-signal hover:underline">{i.driver.full_name}</Link> },
            { label: 'Veículo', value: <Link href={`/veiculos/${i.vehicle.id}`} className="text-signal hover:underline">{i.vehicle.brand} {i.vehicle.model} · {formatPlate(i.vehicle.plate)}</Link> },
            { label: 'Iniciada por', value: `${i.creator?.full_name ?? '—'} em ${formatDateTime(i.created_at)}` },
          ]} />
        </CardContent>
      </Card>

      {draft ? (
        <InspectionEditor
          id={i.id}
          kind={i.kind}
          initial={{
            performedAt: isoToLocalDateTime(i.performed_at),
            odometer: i.odometer_km?.toString() ?? '',
            fuel: i.fuel_level?.toString() ?? '',
            condition: i.general_condition ?? '',
            checklist: i.checklist,
            accessories: i.accessories,
            notes: i.notes ?? '',
          }}
          photoKinds={[...new Set(i.photos.map((p) => p.kind))]}
          deliveryOdometer={deliveryOdometer}
          maxDateTime={maxInspectionDateTime()}
          photos={<InspectionPhotos inspectionId={i.id} photos={photos} />}
        />
      ) : (
        <div className="grid gap-5">
          <Card>
            <CardContent>
              <h2 className="mb-3 text-base font-semibold">Registro</h2>
              <DetailList items={[
                { label: 'Data e hora', value: formatDateTime(i.performed_at) },
                { label: 'Quilometragem', value: i.odometer_km != null ? `${km.format(i.odometer_km)} km` : null, mono: true },
                { label: 'Combustível', value: fuelLabel(i.fuel_level) },
                { label: 'Condições gerais', value: i.general_condition ? CONDITIONS[i.general_condition] : null },
                { label: 'Observações', value: i.notes, wide: true },
              ]} />
            </CardContent>
          </Card>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardContent>
                <h2 className="mb-3 text-base font-semibold">Checklist</h2>
                <ul className="grid gap-1.5">
                  {CHECKLIST_ITEMS.map((c) => {
                    const e = i.checklist[c.key]
                    return (
                      <li key={c.key} className="flex items-start justify-between gap-3 border-b border-border/60 pb-1.5 text-sm last:border-0">
                        <span>{c.label}{e?.note && <span className="block text-xs text-muted-foreground">{e.note}</span>}</span>
                        <StatusBadge label={!e ? 'Não verificado' : e.status === 'ok' ? 'OK' : 'Avaria'} tone={!e ? 'neutral' : e.status === 'ok' ? 'positive' : 'negative'} />
                      </li>
                    )
                  })}
                </ul>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <h2 className="mb-3 text-base font-semibold">{i.kind === 'entrega' ? 'Acessórios entregues' : 'Acessórios devolvidos'}</h2>
                <ul className="grid grid-cols-2 gap-1.5 text-sm">
                  {ACCESSORIES.map((a) => {
                    const has = i.accessories.includes(a.key)
                    return (
                      <li key={a.key} className={has ? '' : 'text-muted-foreground line-through decoration-muted-foreground/50'}>
                        {has ? '✓ ' : '✗ '}{a.label}
                      </li>
                    )
                  })}
                </ul>
              </CardContent>
            </Card>
          </div>
          <section aria-labelledby="fotos">
            <h2 id="fotos" className="mb-3 text-base font-semibold">Fotos ({photos.length})</h2>
            <PhotoGrid photos={photos} />
          </section>
        </div>
      )}
    </>
  )
}
