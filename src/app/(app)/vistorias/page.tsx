import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, ClipboardCheck, Plus } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { StatusBadge } from '@/components/common/status-badge'
import { UrlSelect } from '@/components/common/url-select'
import { formatDateTime } from '@/lib/br/date'
import { formatPlate } from '@/lib/br/vehicle'
import { formatRentalNumber } from '@/lib/rentals'
import { firstParam } from '@/lib/search'
import {
  INSPECTION_KINDS, INSPECTION_STATUS, INSPECTIONS_PAGE_SIZE, damagedItems, formatInspectionNumber, fuelLabel, type InspectionKind,
} from '@/modules/inspections/config'
import { inspectionCounts, listInspections, type InspectionFilter } from '@/modules/inspections/queries'

export const metadata: Metadata = { title: 'Vistorias' }

const FILTERS = [
  { value: 'andamento', label: 'Em andamento' },
  { value: 'concluidas', label: 'Concluídas' },
  { value: 'canceladas', label: 'Canceladas' },
]
const km = new Intl.NumberFormat('pt-BR')

export default async function InspectionsPage({ searchParams }: PageProps<'/vistorias'>) {
  await requirePermission('rentals.manage')
  const sp = await searchParams
  const q = firstParam(sp.q)
  const raw = firstParam(sp.situacao)
  const filter: InspectionFilter = raw === 'andamento' || raw === 'concluidas' || raw === 'canceladas' ? raw : 'todas'
  const rawKind = firstParam(sp.tipo)
  const kind = rawKind === 'entrega' || rawKind === 'devolucao' ? (rawKind as InspectionKind) : undefined
  const page = parsePage(sp.pagina)
  const [{ rows, total }, counts] = await Promise.all([listInspections({ q, filter, kind, page }), inspectionCounts()])
  const filtered = Boolean(q || filter !== 'todas' || kind)

  return (
    <>
      <PageHeader
        title="Vistorias"
        description={`${counts.draft} em andamento · ${counts.done} concluídas${filtered ? ` · ${total} ${total === 1 ? 'encontrada' : 'encontradas'}` : ''}`}
        actions={<Button asChild><Link href="/vistorias/nova"><Plus /> Nova vistoria</Link></Button>}
      />
      <ListToolbar placeholder="Buscar por motorista, placa ou número" filters={FILTERS} />
      <div className="mb-4 max-w-xs">
        <UrlSelect param="tipo" label="Tipo de vistoria" allLabel="Entrega e devolução" options={Object.entries(INSPECTION_KINDS).map(([value, label]) => ({ value, label }))} />
      </div>
      {rows.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title={filtered ? 'Nenhuma vistoria encontrada' : 'Nenhuma vistoria registrada'}
          description={filtered ? 'Ajuste a busca ou os filtros.' : 'Faça a vistoria de entrega ao entregar o veículo e a de devolução ao recebê-lo de volta.'}
        />
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-2">
            {rows.map((i) => {
              const damages = damagedItems(i.checklist).length
              return (
                <li key={i.id}>
                  <Link href={`/vistorias/${i.id}`} className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 hover:bg-secondary">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="truncate font-semibold">
                          {INSPECTION_KINDS[i.kind]} · <span className="font-normal">{i.driver.full_name}</span>
                        </p>
                        <StatusBadge {...INSPECTION_STATUS[i.status]} />
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        <span className="font-mono text-foreground">{formatInspectionNumber(i.number)}</span> · {formatRentalNumber(i.rental.number)} ·{' '}
                        {i.vehicle.brand} {i.vehicle.model} <span className="font-mono">{formatPlate(i.vehicle.plate)}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(i.performed_at)}
                        {i.odometer_km != null && ` · ${km.format(i.odometer_km)} km`}
                        {i.fuel_level != null && ` · combustível ${fuelLabel(i.fuel_level)}`}
                        {damages > 0 && <span className="text-negative"> · {damages} {damages === 1 ? 'avaria' : 'avarias'}</span>}
                      </p>
                    </div>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ul>
          <Pagination page={page} pageSize={INSPECTIONS_PAGE_SIZE} total={total} basePath="/vistorias" params={{ q, situacao: raw, tipo: rawKind }} />
        </>
      )}
    </>
  )
}
