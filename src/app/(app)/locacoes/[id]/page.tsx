import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Car, ClipboardCheck, GitCompareArrows, History, UserRound } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { createClient } from '@/lib/supabase/server'
import { Card, CardContent } from '@/components/ui/card'
import { DetailList } from '@/components/common/detail-list'
import { DetailTabs } from '@/components/common/detail-tabs'
import { EmptyState } from '@/components/common/empty-state'
import { StatusBadge } from '@/components/common/status-badge'
import { formatCpf } from '@/lib/br/cpf'
import { formatDate, formatDateTime, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { BILLING_PERIODS, PAYMENT_METHODS, RECEIVABLE_KINDS, RECEIVABLE_SITUATION, RENTAL_STATUS, VEHICLE_STATUS } from '@/lib/labels'
import { formatRentalNumber, receivableSituation, recurrenceLabel } from '@/lib/rentals'
import { firstParam } from '@/lib/search'
import { getAvailableVehicles } from '@/modules/rentals/queries'
import { RentalActions } from '@/modules/rentals/rental-actions'
import { rentLabel } from '@/components/rentals/rental-list'
import { DepositPanel } from '@/components/finance/deposit-panel'
import { getRentalDeposit } from '@/modules/finance/queries'
import { getRentalContract } from '@/modules/contracts/queries'
import { ContractPanel } from '@/components/contracts/contract-panel'
import { CONTRACT_KINDS } from '@/modules/contracts/template'
import { Button } from '@/components/ui/button'
import { StartInspectionButton } from '@/components/inspections/inspection-actions'
import { INSPECTION_KINDS, INSPECTION_STATUS, formatInspectionNumber, fuelLabel } from '@/modules/inspections/config'
import { getRentalInspections } from '@/modules/inspections/queries'

export const metadata: Metadata = { title: 'Locação' }

const km = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n.toLocaleString('pt-BR')} km`)

export default async function RentalPage({ params, searchParams }: PageProps<'/locacoes/[id]'>) {
  const profile = await requirePermission('rentals.manage')
  const { id } = await params
  const tab = firstParam((await searchParams).aba)
  const supabase = await createClient()

  const { data: r } = await supabase
    .from('rentals')
    .select('*, driver:drivers(id, full_name, cpf, mobile_phone, status), vehicle:vehicles(id, brand, model, plate, color, odometer_km, status)')
    .eq('id', id)
    .maybeSingle()
  if (!r || !r.driver || !r.vehicle) notFound()

  const canFinance = can(profile.role, 'finance.view')
  const [{ data: receivables }, { data: segments }, { data: events }, available, deposit, contract, inspections] = await Promise.all([
    supabase.from('receivables').select('*').eq('rental_id', id).order('kind').order('installment_number'),
    supabase.from('rental_vehicles').select('*, vehicle:vehicles(brand, model, plate)').eq('rental_id', id).order('start_date'),
    supabase.from('rental_events').select('*, actor:profiles(full_name)').eq('rental_id', id).order('occurred_at', { ascending: false }),
    r.status === 'ativa' || r.status === 'suspensa' ? getAvailableVehicles() : Promise.resolve([]),
    canFinance ? getRentalDeposit(id) : Promise.resolve(null),
    getRentalContract(id),
    getRentalInspections(id),
  ])
  const { data: company } = await supabase.from('company_settings').select('require_signed_contract').eq('id', 1).maybeSingle()
  const requireSigned = Boolean(company?.require_signed_contract)

  const today = todayISO()
  const items = receivables ?? []
  const active = items.filter((i) => i.status !== 'cancelado')
  const sumCents = (f: (i: (typeof active)[number]) => number | null) => active.reduce((s, i) => s + Math.round(Number(f(i) ?? 0) * 100), 0) / 100
  const contracted = sumCents((i) => i.updated_amount)
  const received = sumCents((i) => i.amount_paid)
  const openBalance = sumCents((i) => i.balance_amount)
  const overdue = active.filter((i) => receivableSituation(i.status, i.due_date, today) === 'vencido')
  const segment = (segments ?? []).find((s) => s.end_date === null) ?? null
  const amendStarts = items
    .filter((i) => i.kind === 'aluguel' && i.status === 'em_aberto' && Number(i.amount_paid) === 0 && i.period_start)
    .map((i) => i.period_start as string)
  const kmDriven = (segments ?? []).reduce((s, g) => s + (g.odometer_end !== null ? g.odometer_end - g.odometer_start : 0), 0)

  const resumo = (
    <div className="grid gap-4">
      <Card><CardContent className="grid gap-4">
        <h3 className="text-sm font-semibold text-signal">Período e valores</h3>
        <DetailList items={[
          { label: 'Início', value: formatDate(r.start_date) },
          { label: 'Término previsto', value: formatDate(r.expected_end_date) },
          ...(r.actual_end_date ? [{ label: 'Encerrada em', value: formatDate(r.actual_end_date) }] : []),
          { label: 'Aluguel', value: rentLabel(r), mono: true },
          { label: 'Periodicidade', value: BILLING_PERIODS[r.billing_period] },
          { label: 'Vencimento', value: recurrenceLabel(r.billing_period, r.billing_anchor_date) },
          { label: 'Primeiro vencimento', value: formatDate(r.first_due_date) },
          ...(Number(r.fee_amount) ? [{ label: 'Taxas por período', value: `${formatBRL(r.fee_amount)}${r.fee_description ? ` (${r.fee_description})` : ''}`, mono: true }] : []),
          ...(Number(r.discount_amount) ? [{ label: 'Desconto por período', value: formatBRL(r.discount_amount), mono: true }] : []),
          { label: 'Caução', value: Number(r.deposit_amount) ? formatBRL(r.deposit_amount) : 'Sem caução', mono: true },
          { label: 'Forma de pagamento', value: r.payment_method ? PAYMENT_METHODS[r.payment_method] : null },
          { label: 'Modelo de contrato', value: CONTRACT_KINDS[r.contract_kind].label },
        ]} />
      </CardContent></Card>
      <Card><CardContent className="grid gap-4">
        <h3 className="text-sm font-semibold text-signal">Condições</h3>
        <DetailList items={[
          { label: 'Multa por atraso', value: r.late_fine_percent === null ? 'Não contratada' : `${String(r.late_fine_percent).replace('.', ',')}%` },
          { label: 'Juros de mora', value: r.late_interest_percent === null ? 'Não contratados' : `${String(r.late_interest_percent).replace('.', ',')}% ao mês` },
          { label: 'Franquia de km', value: r.km_limit ? `${r.km_limit.toLocaleString('pt-BR')} km por ${r.billing_period === 'semanal' ? 'semana' : 'mês'}` : 'Sem limite' },
          ...(r.excess_km_fee !== null ? [{ label: 'Km excedente', value: `${formatBRL(r.excess_km_fee)} por km`, mono: true }] : []),
          ...((segments ?? []).some((g) => g.odometer_end !== null) ? [{ label: 'Km rodados (veículos já devolvidos)', value: km(kmDriven) }] : []),
          { label: 'Manutenção', value: r.maintenance_policy, wide: true },
          { label: 'Combustível', value: r.fuel_policy, wide: true },
          { label: 'Seguro', value: r.insurance_terms, wide: true },
          { label: 'Observações', value: r.notes, wide: true },
          ...(r.status_reason ? [{ label: r.status === 'suspensa' ? 'Motivo da suspensão' : r.status === 'cancelada' ? 'Motivo do cancelamento' : 'Observação de encerramento', value: r.status_reason, wide: true }] : []),
          ...(r.allow_concurrent ? [{ label: 'Locação simultânea', value: 'Autorizada pelo administrador' }] : []),
        ]} />
      </CardContent></Card>
    </div>
  )

  const cobrancas = items.length === 0 ? (
    <EmptyState icon={History} title="Nenhuma parcela gerada" description="As parcelas são geradas automaticamente quando a locação é ativada." />
  ) : (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
          <p className="text-xs text-muted-foreground">Total ({active.length} {active.length === 1 ? 'parcela' : 'parcelas'})</p>
          <p className="font-mono text-lg font-semibold">{formatBRL(contracted)}</p>
        </div>
        <div className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
          <p className="text-xs text-muted-foreground">Recebido</p>
          <p className="font-mono text-lg font-semibold">{formatBRL(received)}</p>
        </div>
        <div className="col-span-2 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 sm:col-span-1">
          <p className="text-xs text-muted-foreground">Em aberto</p>
          <p className="font-mono text-lg font-semibold">{formatBRL(openBalance)}</p>
          {overdue.length > 0 && (
            <p className="text-xs text-negative">{overdue.length} vencida{overdue.length === 1 ? '' : 's'}: <span className="font-mono">{formatBRL(overdue.reduce((s, i) => s + Math.round(Number(i.balance_amount ?? 0) * 100), 0) / 100)}</span></p>
          )}
        </div>
      </div>
      {canFinance
        ? <p className="text-xs text-muted-foreground">Toque em uma parcela para registrar recebimento, juros, multa ou desconto, ou para editar o vencimento e os valores ou excluí-la.</p>
        : <p className="text-xs text-muted-foreground">Recebimentos são registrados pela administração ou gerência.</p>}
      <ul className="grid gap-2">
        {items.map((i) => {
          const sit = receivableSituation(i.status, i.due_date, today)
          const partial = i.status === 'parcialmente_pago'
          const row = (
            <>
              <span className="font-mono text-xs text-muted-foreground">{String(i.installment_number).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">
                  {i.kind === 'aluguel' ? `Vence ${formatDate(i.due_date)}` : `${RECEIVABLE_KINDS[i.kind]} · vence ${formatDate(i.due_date)}`}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {i.kind === 'aluguel' && i.period_start && i.period_end ? `${formatDate(i.period_start)} a ${formatDate(i.period_end)}` : i.description}
                  {i.kind === 'aluguel' && i.days < i.period_days && ` · proporcional ${i.days}/${i.period_days} dias`}
                  {i.status === 'cancelado' && i.canceled_reason && ` · ${i.canceled_reason}`}
                </span>
              </span>
              <span className="text-right">
                <span className={`block font-mono text-sm ${i.status === 'cancelado' ? 'line-through' : ''}`}>{formatBRL(i.updated_amount)}</span>
                {partial && <span className="block text-xs text-muted-foreground">saldo <span className="font-mono">{formatBRL(i.balance_amount)}</span></span>}
                <StatusBadge {...RECEIVABLE_SITUATION[sit]} />
              </span>
            </>
          )
          const cls = `flex items-center gap-3 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10 ${i.status === 'cancelado' ? 'opacity-60' : ''}`
          return (
            <li key={i.id}>
              {canFinance ? <Link href={`/financeiro/parcelas/${i.id}`} className={`${cls} hover:bg-secondary/50`}>{row}</Link> : <div className={cls}>{row}</div>}
            </li>
          )
        })}
      </ul>
    </div>
  )

  const veiculos = (segments ?? []).length === 0 ? (
    <EmptyState icon={Car} title="Veículo ainda não entregue" description="O período de uso começa na ativação da locação." />
  ) : (
    <ul className="grid gap-2">
      {(segments ?? []).map((s) => (
        <li key={s.id} className="rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10">
          <div className="flex items-center justify-between gap-2">
            <Link href={`/veiculos/${s.vehicle_id}`} className="font-semibold hover:text-signal">
              {s.vehicle?.brand} {s.vehicle?.model} · <span className="font-mono">{formatPlate(s.vehicle?.plate)}</span>
            </Link>
            {s.end_date === null && <StatusBadge label="Em uso" tone="signal" />}
          </div>
          <p className="text-xs text-muted-foreground">
            {formatDate(s.start_date)} a {s.end_date ? formatDate(s.end_date) : 'hoje'} · entrega {km(s.odometer_start)}
            {s.odometer_end !== null && ` · devolução ${km(s.odometer_end)} · ${km(s.odometer_end - s.odometer_start)} rodados`}
          </p>
          {s.notes && <p className="mt-1 text-xs">{s.notes}</p>}
        </li>
      ))}
    </ul>
  )

  // Vistorias: válidas (não canceladas) do veículo atual orientam os botões e os diálogos.
  const current = inspections.filter((i) => i.vehicle_id === r.vehicle.id && i.status !== 'cancelada')
  const hintOf = (kind: 'entrega' | 'devolucao') => {
    const i = current.find((x) => x.kind === kind)
    return i ? { status: i.status as 'rascunho' | 'concluida', odometer: i.odometer_km } : null
  }
  const deliveryHint = hintOf('entrega')
  const returnHint = hintOf('devolucao')
  const pre = ['pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado'].includes(r.status)
  const canStartDelivery = !deliveryHint && (pre || r.status === 'ativa' || r.status === 'suspensa')
  const canStartReturn = !returnHint && ['ativa', 'suspensa', 'encerrada'].includes(r.status)
  // Pares entrega × devolução concluídas por veículo (troca de veículo gera mais de um par).
  const pairs = [...new Set(inspections.map((i) => i.vehicle_id))].flatMap((vehicleId) => {
    const d = inspections.find((i) => i.vehicle_id === vehicleId && i.kind === 'entrega' && i.status === 'concluida')
    const ret = inspections.find((i) => i.vehicle_id === vehicleId && i.kind === 'devolucao' && i.status === 'concluida')
    return d && ret ? [{ vehicleId, plate: d.vehicle.plate, delivery: d.id, ret: ret.id }] : []
  })

  const vistorias = (
    <div className="grid grid-cols-1 gap-3">
      {(canStartDelivery || canStartReturn) && (
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          {canStartDelivery && <StartInspectionButton rentalId={r.id} kind="entrega" />}
          {canStartReturn && <StartInspectionButton rentalId={r.id} kind="devolucao" variant={canStartDelivery ? 'outline' : 'default'} />}
        </div>
      )}
      {pairs.map((pr) => (
        <Button key={pr.vehicleId} asChild variant="outline" className="justify-start">
          <Link href={`/vistorias/comparar?entrega=${pr.delivery}&devolucao=${pr.ret}`}>
            <GitCompareArrows /> Comparar entrega × devolução{pairs.length > 1 ? ` · ${formatPlate(pr.plate)}` : ''}
          </Link>
        </Button>
      ))}
      {inspections.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="Nenhuma vistoria"
          description="Faça a vistoria de entrega antes de ativar e a de devolução ao receber o veículo de volta." />
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {inspections.map((i) => (
            <li key={i.id}>
              <Link href={`/vistorias/${i.id}`} className={`flex items-center gap-3 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50 ${i.status === 'cancelada' ? 'opacity-60' : ''}`}>
                <ClipboardCheck className="size-5 shrink-0 text-signal" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{INSPECTION_KINDS[i.kind]} · <span className="font-mono">{formatInspectionNumber(i.number)}</span></span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {formatDateTime(i.performed_at)} · <span className="font-mono">{formatPlate(i.vehicle.plate)}</span>
                    {i.odometer_km !== null && ` · ${km(i.odometer_km)}`}
                    {i.fuel_level !== null && ` · ${fuelLabel(i.fuel_level)}`}
                  </span>
                </span>
                <StatusBadge {...INSPECTION_STATUS[i.status]} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">Vistorias concluídas não podem ser alteradas. Para corrigir, cancele com motivo e faça outra.</p>
    </div>
  )

  const historico = (
    <ol className="grid gap-3 border-l border-border pl-4">
      {(events ?? []).map((e) => (
        <li key={e.id} className="relative">
          <span className="absolute top-1.5 -left-[1.3rem] size-2 rounded-full bg-signal" aria-hidden />
          <p className="text-sm">{e.description}</p>
          <p className="text-xs text-muted-foreground">{formatDateTime(e.occurred_at)} · {e.actor?.full_name ?? 'Sistema'}</p>
        </li>
      ))}
    </ol>
  )

  return (
    <>
      <Card className="mb-5">
        <CardContent className="flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[0.68rem] tracking-[0.25em] text-signal uppercase">Locação · {formatRentalNumber(r.number)}</p>
            <h1 className="text-xl leading-tight">{rentLabel(r)}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <StatusBadge {...RENTAL_STATUS[r.status]} />
              {overdue.length > 0 && <StatusBadge label={`${overdue.length} vencida${overdue.length === 1 ? '' : 's'}`} tone="negative" />}
            </div>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <Link href={`/motoristas/${r.driver.id}`} className="flex items-center gap-2 rounded-lg bg-secondary/60 px-3 py-2 hover:text-signal">
                <UserRound className="size-4 shrink-0 text-signal" aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{r.driver.full_name}</span>
                  <span className="block font-mono text-xs text-muted-foreground">{formatCpf(r.driver.cpf)}</span>
                </span>
              </Link>
              <Link href={`/veiculos/${r.vehicle.id}`} className="flex items-center gap-2 rounded-lg bg-secondary/60 px-3 py-2 hover:text-signal">
                <Car className="size-4 shrink-0 text-signal" aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{r.vehicle.brand} {r.vehicle.model}</span>
                  <span className="block font-mono text-xs text-muted-foreground">{formatPlate(r.vehicle.plate)} · {VEHICLE_STATUS[r.vehicle.status].label}</span>
                </span>
              </Link>
            </div>
          </div>
          <RentalActions
            rental={{
              id: r.id, status: r.status, start_date: r.start_date, expected_end_date: r.expected_end_date,
              billing_period: r.billing_period, rent_amount: Number(r.rent_amount), fee_amount: Number(r.fee_amount),
              discount_amount: Number(r.discount_amount),
            }}
            today={today}
            vehicleOdometer={r.vehicle.odometer_km}
            segment={segment ? { start_date: segment.start_date, odometer_start: segment.odometer_start } : null}
            amendStarts={amendStarts}
            availableVehicles={available}
            canAmend={can(profile.role, 'rentals.amend')}
            contract={{ status: contract.contract?.status ?? null, requireSigned }}
            inspections={{ delivery: deliveryHint, ret: returnHint }}
          />
        </CardContent>
      </Card>

      <DetailTabs
        initial={tab}
        tabs={[
          { value: 'resumo', label: 'Resumo', content: resumo },
          { value: 'cobrancas', label: 'Cobranças', content: cobrancas },
          ...(deposit ? [{
            value: 'caucao', label: 'Caução',
            content: <DepositPanel rental={{ id: r.id, status: r.status, deposit_amount: Number(r.deposit_amount), payment_method: r.payment_method }}
              data={deposit} canManage={can(profile.role, 'finance.manage')} today={today} />,
          }] : []),
          { value: 'veiculos', label: 'Veículos', content: veiculos },
          { value: 'vistorias', label: 'Vistorias', content: vistorias },
          {
            value: 'contrato', label: 'Contrato',
            content: <ContractPanel rental={{ id: r.id, number: r.number, status: r.status, contractKind: r.contract_kind }} data={contract}
              canCancel={can(profile.role, 'contracts.cancel')} today={today} />,
          },
          { value: 'historico', label: 'Histórico', content: historico },
        ]}
      />
    </>
  )
}
