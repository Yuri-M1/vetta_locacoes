import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { lessorDocument } from '@/lib/company-document'
import { formatCpf } from '@/lib/br/cpf'
import { formatDateTime } from '@/lib/br/date'
import { formatPhone } from '@/lib/br/phone'
import { formatPlate } from '@/lib/br/vehicle'
import { formatRentalNumber } from '@/lib/rentals'
import { CONTRACT_STATUS } from '@/lib/labels'
import { formatContractNumber } from '@/modules/contracts/template'
import { compareInspections, formatInspectionNumber, INSPECTIONS_BUCKET } from '@/modules/inspections/config'
import { renderInspectionPdf } from '@/modules/inspections/pdf'
import { getInspection } from '@/modules/inspections/queries'

/**
 * Relatório da vistoria em PDF, gerado a cada pedido a partir dos dados gravados (que ficam
 * imutáveis depois da conclusão). A devolução inclui a comparação com a entrega concluída.
 * Cada acesso fica na auditoria (documento com dados pessoais do motorista).
 */
export async function GET(request: Request, { params }: RouteContext<'/vistorias/[id]/pdf'>) {
  await requirePermission('rentals.manage')
  const { id } = await params
  const i = await getInspection(id, { signed: false })
  if (!i) return new Response('Vistoria não encontrada.', { status: 404 })

  const supabase = await createClient()
  const [{ data: c }, delivery] = await Promise.all([
    supabase.from('company_settings').select('person_type, legal_name, trade_name, cnpj, cpf, phone, email').eq('id', 1).maybeSingle(),
    i.kind === 'devolucao'
      ? supabase.from('inspections').select('id').eq('rental_id', i.rental_id).eq('vehicle_id', i.vehicle_id)
          .eq('kind', 'entrega').eq('status', 'concluida').maybeSingle()
          .then(async ({ data }) => (data ? getInspection(data.id, { signed: false }) : null))
      : Promise.resolve(null),
  ])

  // Miniaturas JPEG (ou o original, se não houver miniatura) para o relatório.
  const bucket = supabase.storage.from(INSPECTIONS_BUCKET)
  const photos = await Promise.all(i.photos.map(async (p) => {
    const { data } = await bucket.download(p.thumb_path ?? p.storage_path)
    return {
      kind: p.kind, caption: p.caption, sha256: p.sha256, taken: formatDateTime(p.created_at),
      image: data ? Buffer.from(await data.arrayBuffer()) : null,
    }
  }))

  const number = formatInspectionNumber(i.number)
  const pdf = await renderInspectionPdf({
    number,
    kind: i.kind,
    status: i.status,
    company: {
      name: c?.legal_name || c?.trade_name || 'Vetta Locações',
      document: lessorDocument(c),
      contact: [c?.phone ? formatPhone(c.phone) : null, c?.email].filter(Boolean).join(' · ') || null,
    },
    performedAt: formatDateTime(i.performed_at),
    rental: `Locação ${formatRentalNumber(i.rental.number)}`,
    contract: i.contract ? `Contrato ${formatContractNumber(i.contract.number)} (${CONTRACT_STATUS[i.contract.status].label.toLowerCase()})` : null,
    driver: { name: i.driver.full_name, cpf: formatCpf(i.driver.cpf) },
    vehicle: { title: `${i.vehicle.brand} ${i.vehicle.model}`, plate: formatPlate(i.vehicle.plate), color: i.vehicle.color, year: i.vehicle.model_year, renavam: i.vehicle.renavam },
    odometer: i.odometer_km,
    fuel: i.fuel_level,
    condition: i.general_condition,
    checklist: i.checklist,
    accessories: i.accessories,
    notes: i.notes,
    finished: i.finished_at ? `Concluída em ${formatDateTime(i.finished_at)}${i.finisher?.full_name ? ` por ${i.finisher.full_name}` : ''}.` : null,
    canceled: i.canceled_at ? `${formatDateTime(i.canceled_at)} · ${i.cancel_reason ?? ''}` : null,
    photos,
    comparison: delivery
      ? {
          ...compareInspections(delivery, i),
          deliveryNumber: formatInspectionNumber(delivery.number),
          deliveryOdometer: delivery.odometer_km,
          deliveryFuel: delivery.fuel_level,
          deliveryCondition: delivery.general_condition,
        }
      : null,
    generated: formatDateTime(new Date()),
  })

  const download = new URL(request.url).searchParams.get('download') === '1'
  await supabase.rpc('log_event', {
    p_action: download ? 'inspection.downloaded' : 'inspection.viewed', p_table_name: 'inspections', p_record_id: i.id,
    p_context: { number, kind: i.kind, status: i.status },
  })
  return new Response(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${number}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
