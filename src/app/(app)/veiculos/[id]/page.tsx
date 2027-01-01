/* eslint-disable @next/next/no-img-element -- foto principal via URL assinada temporária */
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Pencil } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { createClient } from '@/lib/supabase/server'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { DeleteRecordButton } from '@/components/common/delete-record-button'
import { DetailList } from '@/components/common/detail-list'
import { DetailTabs } from '@/components/common/detail-tabs'
import { ExpiryBadge } from '@/components/common/expiry-badge'
import { HistoryTimeline, type HistoryEntry } from '@/components/common/history-timeline'
import { StatusBadge } from '@/components/common/status-badge'
import { VehicleTypeIcon } from '@/components/common/vehicle-type-icon'
import { MediaGallery } from '@/components/media/media-gallery'
import { formatDate, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { ACQUISITION_TYPES, FUEL_TYPES, VEHICLE_DOCUMENT_KINDS, VEHICLE_PHOTO_KINDS, VEHICLE_STATUS } from '@/lib/labels'
import { firstParam } from '@/lib/search'
import { deleteVehicleAction } from '@/modules/vehicles/actions'
import { getAlertDays } from '@/modules/drivers/queries'
import { listRentalsFor } from '@/modules/rentals/queries'
import { RentalsTab } from '@/components/rentals/rentals-tab'
import { isOpenRental } from '@/lib/rentals'
import { flowLabel, flowTitle, flowWindow, parsePeriod, periodLabel, type FlowGrain } from '@/lib/periods'
import { FlowCharts, type FlowRow } from '@/components/dashboard/charts'
import { PeriodFilter } from '@/components/common/period-filter'
import { FinanceSnapshot } from '@/components/finance/finance-snapshot'
import { MaintenanceAlerts } from '@/components/maintenance/maintenance-alerts'
import { MaintenanceList } from '@/components/maintenance/maintenance-list'
import { PlannedList } from '@/components/maintenance/planned-list'
import { ExpenseMiniList } from '@/components/finance/expense-mini-list'
import { RecurrenceList } from '@/components/finance/recurrence-list'
import { getFinancePeriods, getFinanceSummary, getVehiclePayback, listRecurrences, listVehicleExpenses } from '@/modules/finance/queries'
import { VehiclePaybackCard } from '@/components/finance/vehicle-payback'
import { getMaintenanceAlerts, listMaintenance, listPlannedMaintenance } from '@/modules/maintenance/records-queries'
import { CalendarPlus, Plus, Repeat } from 'lucide-react'
import { Suspense } from 'react'
import { ListingTab } from '@/modules/listings/listing-tab'

export const metadata: Metadata = { title: 'Veículo' }

const REQUIRED_PHOTOS = ['frontal', 'traseira', 'lateral_esquerda', 'lateral_direita', 'interna', 'painel']
const REQUIRED_DOCS = ['crlv']
const km = new Intl.NumberFormat('pt-BR')

export default async function VehiclePage({ params, searchParams }: PageProps<'/veiculos/[id]'>) {
  const profile = await requirePermission('vehicles.manage')
  const { id } = await params
  const sp = await searchParams
  const tab = firstParam(sp.aba)
  const supabase = await createClient()

  const { data: v } = await supabase.from('vehicles').select('*, vehicle_types(name, base_kind)').eq('id', id).is('deleted_at', null).maybeSingle()
  if (!v) notFound()

  const canFinance = can(profile.role, 'finance.view')
  // Demonstrativo: período da URL (vindo do dashboard ou do filtro da aba); padrão, últimos 12 meses.
  const finPeriod = parsePeriod({ periodo: firstParam(sp.periodo), de: firstParam(sp.de), ate: firstParam(sp.ate) }, todayISO(), '12m')
  const finQuery = new URLSearchParams({ periodo: finPeriod.preset, ...(finPeriod.preset === 'personalizado' ? { de: finPeriod.from, ate: finPeriod.to } : {}) })
  const canExpenses = can(profile.role, 'finance.manage')
  // Fluxo previsto × realizado: semana a semana ou mês a mês (?fluxo=semana).
  const grain: FlowGrain = firstParam(sp.fluxo) === 'semana' ? 'semana' : 'mes'
  const flowRange = flowWindow(grain, todayISO())
  const [alertDays, { data: photo }, { data: history }, rentals, maintAlerts, maint, finance, planned, expenses, recurrences, flow, payback] = await Promise.all([
    getAlertDays(),
    supabase.from('vehicle_photos').select('thumb_path, storage_path').eq('vehicle_id', id).eq('kind', 'frontal')
      .order('created_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc('record_history', { p_entity: 'vehicles', p_id: id }),
    listRentalsFor('vehicle_id', id),
    // Itens do plano sem nenhum registro não aparecem na aba.
    getMaintenanceAlerts(id, ['vencida', 'proxima', 'ok']),
    listMaintenance({ page: 1, period: null, vehicleId: id }),
    canFinance ? getFinanceSummary(finPeriod, { vehicleId: id }) : Promise.resolve(null),
    listPlannedMaintenance({ vehicleId: id }),
    canExpenses ? listVehicleExpenses(id) : Promise.resolve(null),
    canExpenses ? listRecurrences({ vehicleId: id }) : Promise.resolve([]),
    canFinance ? getFinancePeriods(flowRange, grain, id) : Promise.resolve([]),
    canFinance ? getVehiclePayback(id) : Promise.resolve(null),
  ])
  const hasExpenses = Boolean(expenses && (recurrences.length || expenses.upcoming.length || expenses.recent.length))
  const reserved = v.status === 'disponivel' && rentals.some((r) => isOpenRental(r.status))
  const photoUrl = photo
    ? (await supabase.storage.from('vehicles').createSignedUrl(photo.thumb_path ?? photo.storage_path, 600)).data?.signedUrl
    : null

  const today = todayISO()
  const title = `${v.brand} ${v.model}`
  const flowRows: FlowRow[] = flow.map((p) => ({
    label: flowLabel(grain, p.period_start),
    title: flowTitle(grain, p.period_start, p.period_end),
    current: p.period_start <= today && today <= p.period_end,
    revenue_expected: Number(p.revenue_expected),
    expense_expected: Number(p.expense_expected),
    result_expected: Number(p.result_expected),
    received: Number(p.received),
    expense_paid: Number(p.expense_paid),
    result_realized: Number(p.result_realized),
  }))
  const flowHref = (g: FlowGrain) => {
    const q = new URLSearchParams(finQuery)
    q.set('aba', 'financeiro')
    if (g === 'semana') q.set('fluxo', 'semana')
    return `/veiculos/${id}?${q}`
  }
  const expiry = (label: string, date: string | null) =>
    date ? <span className="flex flex-wrap items-center gap-2">{formatDate(date)} <ExpiryBadge label={label} date={date} today={today} alertDays={alertDays} /></span> : null

  const info = (
    <div className="grid gap-4">
      <Card><CardContent className="grid gap-4">
        <h3 className="text-sm font-semibold text-signal">Identificação</h3>
        <DetailList items={[
          { label: 'Tipo', value: v.vehicle_types?.name },
          { label: 'Placa', value: formatPlate(v.plate), mono: true },
          { label: 'Marca / modelo', value: title },
          { label: 'Versão', value: v.version },
          { label: 'Ano', value: `${v.manufacture_year}/${v.model_year}` },
          { label: 'Cor', value: v.color },
          { label: 'Combustível', value: FUEL_TYPES[v.fuel] },
          { label: 'Motorização', value: v.engine },
          { label: 'Quilometragem', value: `${km.format(v.odometer_km)} km` },
          { label: 'Renavam', value: v.renavam, mono: true },
          { label: 'Chassi', value: v.chassis, mono: true },
        ]} />
      </CardContent></Card>
      <Card><CardContent className="grid gap-4">
        <h3 className="text-sm font-semibold text-signal">Documentação</h3>
        <DetailList items={[
          { label: 'Licenciamento', value: expiry('Licenciamento', v.licensing_due_date) },
          { label: 'IPVA', value: expiry('IPVA', v.ipva_due_date) },
          { label: 'Seguro', value: v.has_insurance ? v.insurer : 'Sem seguro' },
          ...(v.has_insurance ? [
            { label: 'Apólice', value: v.insurance_policy_number, mono: true },
            { label: 'Vencimento do seguro', value: expiry('Seguro', v.insurance_due_date) },
          ] : []),
        ]} />
      </CardContent></Card>
      <Card><CardContent className="grid gap-4">
        <h3 className="text-sm font-semibold text-signal">Aquisição e situação</h3>
        <DetailList items={[
          { label: 'Data de aquisição', value: v.acquisition_date ? formatDate(v.acquisition_date) : null },
          { label: 'Valor de aquisição', value: v.acquisition_value !== null ? formatBRL(v.acquisition_value) : null, mono: true },
          { label: 'Forma de aquisição', value: v.acquisition_type ? ACQUISITION_TYPES[v.acquisition_type] : null },
          { label: 'Situação', value: VEHICLE_STATUS[v.status].label },
          { label: 'Observações da aquisição', value: v.acquisition_notes, wide: true },
          { label: 'Observações', value: v.notes, wide: true },
          { label: 'Cadastrado em', value: formatDate(v.created_at) },
        ]} />
      </CardContent></Card>
    </div>
  )

  return (
    <>
      <Card className="mb-5">
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <span className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary ring-1 ring-signal/40">
              {photoUrl ? <img src={photoUrl} alt={`Foto frontal de ${title}`} className="size-full object-cover" /> : <VehicleTypeIcon kind={v.vehicle_types?.base_kind} className="size-7 text-signal" aria-hidden />}
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[0.68rem] tracking-[0.25em] text-signal uppercase">{v.vehicle_types?.name ?? 'Veículo'} · {formatPlate(v.plate)}</p>
              <h1 className="text-xl leading-tight break-words">{title}</h1>
              <p className="text-xs text-muted-foreground">{[v.version, `${v.manufacture_year}/${v.model_year}`, v.color].filter(Boolean).join(' · ')}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <StatusBadge {...VEHICLE_STATUS[v.status]} />
                {reserved && <StatusBadge label="Reservado em locação" tone="signal" />}
                <ExpiryBadge label="Licenciamento" date={v.licensing_due_date} today={today} alertDays={alertDays} />
                <ExpiryBadge label="IPVA" date={v.ipva_due_date} today={today} alertDays={alertDays} />
                <ExpiryBadge label="Seguro" date={v.insurance_due_date} today={today} alertDays={alertDays} />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
            <Button asChild><Link href={`/veiculos/${v.id}/editar`}><Pencil /> Editar</Link></Button>
            {can(profile.role, 'records.delete') && v.status !== 'locado' && (
              <DeleteRecordButton
                title="Excluir veículo?"
                description={`${title} (${formatPlate(v.plate)}) deixará de aparecer na frota. O histórico, as fotos e os documentos são preservados para auditoria.`}
                action={deleteVehicleAction.bind(null, v.id)}
                redirectTo="/veiculos"
              />
            )}
          </div>
        </CardContent>
      </Card>

      <DetailTabs
        initial={tab}
        tabs={[
          { value: 'informacoes', label: 'Informações', content: info },
          {
            value: 'fotos',
            label: 'Fotos',
            content: (
              <MediaGallery
                target="vehicle_photo"
                parentId={v.id}
                kinds={VEHICLE_PHOTO_KINDS}
                required={REQUIRED_PHOTOS}
                canDelete={can(profile.role, 'documents.delete')}
                withCaption
              />
            ),
          },
          ...(v.status !== 'vendido' ? [{ value: 'anuncio', label: 'Anúncio', content: (
            <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando o anúncio…</p>}>
              <ListingTab vehicleId={v.id} canEdit={can(profile.role, 'vehicles.listing')} />
            </Suspense>
          ) }] : []),
          { value: 'locacoes', label: 'Locações', content: (
            <RentalsTab
              rentals={rentals}
              hide="vehicle"
              newHref={`/locacoes/nova?veiculo=${v.id}`}
              canCreate={can(profile.role, 'rentals.manage') && v.status === 'disponivel' && !reserved}
              emptyText="Este veículo ainda não foi alugado."
            />
          ) },
          { value: 'manutencao', label: 'Manutenção', content: (
            <div className="grid gap-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">Quilometragem atual: <span className="font-mono text-foreground">{v.odometer_km.toLocaleString('pt-BR')} km</span></p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline"><Link href={`/manutencao/previstas/nova?veiculo=${id}`}><CalendarPlus /> Prever manutenção</Link></Button>
                  <Button asChild size="sm"><Link href={`/manutencao/nova?veiculo=${id}`}><Plus /> Registrar manutenção</Link></Button>
                  {canExpenses && !hasExpenses && (
                    <>
                      <Button asChild size="sm" variant="outline"><Link href={`/financeiro/despesas/nova?veiculo=${id}&tipo=recorrente`}><Repeat /> Despesa recorrente</Link></Button>
                      <Button asChild size="sm" variant="outline"><Link href={`/financeiro/despesas/nova?veiculo=${id}`}><Plus /> Despesa pontual</Link></Button>
                    </>
                  )}
                </div>
              </div>
              {/* Só aparecem as seções com algum registro. */}
              {!planned.items.length && !maintAlerts.length && !maint.items.length && !hasExpenses && (
                <p className="text-sm text-muted-foreground">Nenhuma manutenção ou despesa registrada para este veículo.</p>
              )}
              {planned.items.length > 0 && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold">Manutenções previstas</h3>
                  <PlannedList items={planned.items} today={today} showVehicle={false} />
                </section>
              )}
              {maintAlerts.length > 0 && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold">Plano preventivo</h3>
                  <MaintenanceAlerts alerts={maintAlerts} showVehicle={false} />
                </section>
              )}
              {maint.items.length > 0 && (
                <section>
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold">Histórico de manutenções</h3>
                    {maint.total > maint.items.length && <Link href={`/manutencao?veiculo=${id}&periodo=ano`} className="text-sm text-signal hover:underline">Ver todas ({maint.total})</Link>}
                  </div>
                  <MaintenanceList items={maint.items} showVehicle={false} />
                </section>
              )}
              {expenses && hasExpenses && (
                <section className="grid gap-3" data-testid="vehicle-expenses">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold">Outras despesas do veículo</h3>
                      <p className="text-xs text-muted-foreground">Seguro, rastreador, IPVA, licenciamento e outros custos, pontuais ou recorrentes.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild size="sm" variant="outline"><Link href={`/financeiro/despesas/nova?veiculo=${id}&tipo=recorrente`}><Repeat /> Despesa recorrente</Link></Button>
                      <Button asChild size="sm" variant="outline"><Link href={`/financeiro/despesas/nova?veiculo=${id}`}><Plus /> Despesa pontual</Link></Button>
                    </div>
                  </div>
                  {recurrences.length > 0 && <RecurrenceList items={recurrences} showVehicle={false} />}
                  {expenses.upcoming.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Próximas a pagar</h4>
                      <ExpenseMiniList items={expenses.upcoming} today={today} />
                    </div>
                  )}
                  {expenses.recent.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Lançadas recentemente</h4>
                      <ExpenseMiniList items={expenses.recent} today={today} />
                    </div>
                  )}
                  <Link href={`/financeiro/despesas?veiculo=${id}`} className="text-sm text-signal hover:underline">Ver todas as despesas do veículo</Link>
                </section>
              )}
            </div>
          ) },
          ...(finance ? [{ value: 'financeiro', label: 'Financeiro', content: (
            <div className="grid gap-3">
              {payback && <VehiclePaybackCard payback={payback} editHref={`/veiculos/${id}/editar`} />}
              <section className="grid gap-3" aria-labelledby="fluxo-titulo">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 id="fluxo-titulo" className="text-sm font-semibold text-signal">Previsto × realizado</h2>
                    <p className="text-xs text-muted-foreground">
                      {grain === 'semana' ? '6 semanas antes e 6 depois da atual' : '5 meses antes e 6 depois do atual'}. Use “Tabela” em cada gráfico para ver os valores.
                    </p>
                  </div>
                  <nav aria-label="Agrupar o fluxo por" className="inline-flex rounded-lg bg-secondary p-0.5 text-xs">
                    {(['semana', 'mes'] as const).map((g) => (
                      <Link key={g} href={flowHref(g)} scroll={false} aria-current={grain === g ? 'page' : undefined}
                        className={`inline-flex min-h-9 items-center rounded-md px-3 transition-colors ${grain === g ? 'bg-card font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
                        {g === 'semana' ? 'Semana a semana' : 'Mês a mês'}
                      </Link>
                    ))}
                  </nav>
                </div>
                <FlowCharts data={flowRows} unit={grain === 'semana' ? 'Semana' : 'Mês'} />
              </section>
              <h2 className="mt-2 text-sm font-semibold text-signal">Resumo do período</h2>
              <PeriodFilter period={finPeriod} />
              <p className="text-sm text-muted-foreground">{periodLabel(finPeriod)}. Valores calculados no banco; cauções ficam fora do resultado.</p>
              <FinanceSnapshot s={finance} title="Veículo" scope="vehicle" reportHref={`/relatorios?relatorio=resumo&${finQuery}&veiculo=${id}`} />
            </div>
          ) }] : []),
          {
            value: 'documentos',
            label: 'Documentos',
            content: (
              <MediaGallery
                target="vehicle_document"
                parentId={v.id}
                kinds={VEHICLE_DOCUMENT_KINDS}
                required={REQUIRED_DOCS}
                canDelete={can(profile.role, 'documents.delete')}
                latestPerKind
              />
            ),
          },
          { value: 'historico', label: 'Histórico', content: <HistoryTimeline entries={(history ?? []) as HistoryEntry[]} /> },
        ]}
      />
    </>
  )
}
