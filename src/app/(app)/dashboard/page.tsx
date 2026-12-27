import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import {
  AlertTriangle, Banknote, Car, CarFront, CheckCircle2, ChevronRight, Circle, FileSignature, KeyRound, Plus, Users, Wallet, Wrench,
} from 'lucide-react'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { TZDate } from '@date-fns/tz'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { createClient } from '@/lib/supabase/server'
import { formatDate, greeting, TIMEZONE, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { EXPENSE_CATEGORIES, VEHICLE_STATUS } from '@/lib/labels'
import { DASHBOARD_PRESETS, monthLabel, parsePeriod, periodLabel, type Period } from '@/lib/periods'
import { formatRentalNumber } from '@/lib/rentals'
import { firstParam } from '@/lib/search'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ExpiryBadge } from '@/components/common/expiry-badge'
import { PeriodFilter } from '@/components/common/period-filter'
import { StatusBadge } from '@/components/common/status-badge'
import { UrlSelect } from '@/components/common/url-select'
import { AmountRow, StatCard } from '@/components/finance/stat-card'
import { MaintenanceAlerts } from '@/components/maintenance/maintenance-alerts'
import {
  DefaultRateChart, ExpenseDistributionChart, ExpensesChart, RevenueChart, RevenueVsMaintenanceChart, VehicleProfitChart,
  type MonthRow, type SliceRow, type VehicleRow,
} from '@/components/dashboard/charts'
import { VehicleRanking } from '@/components/dashboard/vehicle-ranking'
import { TenantHeading } from '@/components/dashboard/tenant-heading'
import { getDashboardFilterOptions, getDashboardFinance, getOperationalOverview, type DashboardFilters } from '@/modules/dashboard/queries'
import { getMaintenanceAlerts } from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Painel' }

type SetupStep = { label: string; done: boolean; href: string }

const MAX_ALERTS = 6
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const pct = (v: number | null | undefined) => `${(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
const neg = (n: number) => (n ? formatBRL(-n) : formatBRL(0))

/** Parâmetros de período para levar a outras telas (financeiro, demonstrativo do veículo). */
function periodQuery(p: Period) {
  const sp = new URLSearchParams({ periodo: p.preset })
  if (p.preset === 'personalizado') {
    sp.set('de', p.from)
    sp.set('ate', p.to)
  }
  return sp.toString()
}

function AlertCard({ icon, title, description, children, footer, className }: {
  icon: ReactNode
  title: string
  description: string
  children?: ReactNode
  footer?: ReactNode
  className?: string
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle><h3 className="flex items-center gap-2 text-base font-semibold">{icon} {title}</h3></CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      {(children || footer) && (
        <CardContent className="grid gap-3">
          {children}
          {footer}
        </CardContent>
      )}
    </Card>
  )
}

function ItemLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex min-h-12 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-secondary">
        <span className="min-w-0 flex-1">{children}</span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  )
}

export default async function DashboardPage({ searchParams }: PageProps<'/dashboard'>) {
  const profile = await requirePermission('dashboard.view')
  const sp = await searchParams
  const supabase = await createClient()
  const isAdmin = can(profile.role, 'settings.company')
  const canFinance = can(profile.role, 'finance.view')
  const today = todayISO()

  const period = parsePeriod({ periodo: firstParam(sp.periodo), de: firstParam(sp.de), ate: firstParam(sp.ate) }, today, 'mes', DASHBOARD_PRESETS)
  const options = await getDashboardFilterOptions()
  const rawVehicle = firstParam(sp.veiculo)
  const rawDriver = firstParam(sp.motorista)
  const filters: DashboardFilters = {
    vehicleId: rawVehicle && UUID.test(rawVehicle) && options.vehicles.some((o) => o.value === rawVehicle) ? rawVehicle : undefined,
    driverId: rawDriver && UUID.test(rawDriver) && options.drivers.some((o) => o.value === rawDriver) ? rawDriver : undefined,
  }
  const filtered = Boolean(filters.vehicleId || filters.driverId)

  const [overview, setup, maintAlerts, fin] = await Promise.all([
    getOperationalOverview(filters),
    isAdmin
      ? Promise.all([
          supabase.from('company_settings').select('*').eq('id', 1).single(),
          supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('active', true),
        ])
      : null,
    filters.driverId ? Promise.resolve([]) : getMaintenanceAlerts(filters.vehicleId),
    canFinance ? getDashboardFinance(period, filters) : Promise.resolve(null),
  ])

  let steps: SetupStep[] = []
  if (setup) {
    const [{ data: company }, { count: usersCount }] = setup
    steps = [
      { label: 'Nome ou razão social e CPF/CNPJ', done: Boolean(company?.legal_name && (company.person_type === 'pf' ? company.cpf : company.cnpj)), href: '/configuracoes/empresa' },
      {
        label: 'Endereço da empresa',
        done: Boolean(company?.address_zip && company?.address_street && company?.address_city && company?.address_state),
        href: '/configuracoes/empresa',
      },
      { label: 'Telefone ou e-mail de contato', done: Boolean(company?.phone || company?.email), href: '/configuracoes/empresa' },
      { label: 'Chave Pix ou conta bancária', done: Boolean(company?.pix_key || company?.bank_account), href: '/configuracoes/empresa' },
      { label: 'Foro dos contratos', done: Boolean(company?.contract_jurisdiction), href: '/configuracoes/empresa' },
      { label: 'Usuários da equipe cadastrados', done: (usersCount ?? 0) > 1, href: '/configuracoes/usuarios' },
    ]
  }
  const pending = steps.filter((s) => !s.done).length
  const firstName = profile.full_name.split(' ')[0]
  const todayLabel = format(TZDate.tz(TIMEZONE), "EEEE, d 'de' MMMM", { locale: ptBR })

  const { fleet, fleetTotal, drivers, alerts, alertDays, rentalAlerts, rentals, overdue, inMaintenance, available, contractsPending } = overview
  const occupancy = fleetTotal ? Math.round((fleet.locado / fleetTotal) * 100) : 0
  const stats = [
    { label: 'Frota', value: fleetTotal, detail: fleetTotal === 1 ? 'veículo ativo' : 'veículos ativos', href: '/veiculos', icon: Car },
    { label: 'Disponíveis', value: fleet.disponivel, detail: 'prontos para locar', href: '/veiculos?situacao=disponivel', icon: CheckCircle2 },
    { label: 'Locados', value: fleet.locado, detail: `${occupancy}% de ocupação`, href: '/veiculos?situacao=locado', icon: CarFront },
    {
      label: 'Em manutenção',
      value: fleet.em_manutencao,
      detail: fleet.indisponivel ? `+ ${fleet.indisponivel} indisponíve${fleet.indisponivel === 1 ? 'l' : 'is'}` : 'fora de operação',
      href: '/veiculos?situacao=em_manutencao',
      icon: Wrench,
    },
    {
      label: 'Motoristas ativos',
      value: drivers.ativo,
      detail: drivers.em_analise ? `${drivers.em_analise} em análise` : 'cadastros aprovados',
      href: '/motoristas?situacao=ativo',
      icon: Users,
    },
    {
      label: 'Contratos pendentes',
      value: contractsPending,
      detail: 'aguardando assinatura',
      href: '/contratos?situacao=pendentes',
      icon: FileSignature,
    },
  ]
  const expired = alerts.filter((a) => a.state === 'vencida').length
  const docCounts = ['CNH', 'Seguro', 'IPVA', 'Licenciamento']
    .map((item) => ({ item, n: alerts.filter((a) => a.item === item).length }))
    .filter((d) => d.n > 0)

  // Dados dos gráficos (valores já calculados no banco; aqui só formatação).
  const q = periodQuery(period)
  const months: MonthRow[] = (fin?.monthly ?? []).map((m) => ({
    month: monthLabel(m.month),
    rent: Number(m.rent),
    received: Number(m.received),
    maintenance: Number(m.maintenance),
    expenses: Number(m.expenses),
    defaultRate: m.default_rate == null ? null : Number(m.default_rate),
  }))
  const windowLabel = fin
    ? fin.window.extended
      ? `${monthLabel(fin.window.from, true)} a ${monthLabel(fin.window.to.slice(0, 8) + '01', true)} · o período escolhido tem menos de 3 meses`
      : `${monthLabel(fin.window.from, true)} a ${monthLabel(fin.window.to.slice(0, 8) + '01', true)}`
    : ''
  const moving = (fin?.vehicles ?? []).filter((v) => v.revenue || v.maintenance || v.expenses)
  const profitRows: VehicleRow[] = (moving.length > 12 ? [...moving.slice(0, 6), ...moving.slice(-6)] : moving).map((v) => ({
    label: `${v.brand} ${v.model}`,
    plate: formatPlate(v.plate),
    result: Number(v.result_competence),
    revenue: Number(v.revenue),
    maintenance: Number(v.maintenance),
    margin: v.margin == null ? null : Number(v.margin),
  }))
  const distTotal = (fin?.distribution ?? []).reduce((acc, d) => acc + Number(d.total), 0)
  const slices: SliceRow[] = (fin?.distribution ?? []).map((d) => ({
    label: d.source === 'operacional' ? (EXPENSE_CATEGORIES[d.category as keyof typeof EXPENSE_CATEGORIES] ?? d.category) : d.category,
    group: d.source as SliceRow['group'],
    total: Number(d.total),
    share: distTotal ? Math.round((Number(d.total) / distTotal) * 1000) / 10 : 0,
  }))
  const s = fin?.summary
  const c = s?.competence
  const filterScope = [
    filters.vehicleId && options.vehicles.find((o) => o.value === filters.vehicleId)?.label,
    filters.driverId && options.drivers.find((o) => o.value === filters.driverId)?.label,
  ].filter(Boolean).join(' · ')

  return (
    <>
      <TenantHeading />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[0.68rem] tracking-[0.25em] text-signal uppercase">{todayLabel}</p>
          <h1 className="mt-1 text-2xl md:text-[1.75rem]">
            {greeting()}, {firstName}
          </h1>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
          {can(profile.role, 'rentals.manage') && (
            <Button asChild className="col-span-2 sm:col-span-1"><Link href="/locacoes/nova"><Plus /> Nova locação</Link></Button>
          )}
          <Button asChild variant="outline"><Link href="/motoristas/novo"><Plus /> Novo motorista</Link></Button>
          <Button asChild variant="outline"><Link href="/veiculos/novo"><Plus /> Novo veículo</Link></Button>
          {canFinance && (
            <Button asChild variant="outline"><Link href="/financeiro/receber?situacao=abertas"><Wallet /> Registrar pagamento</Link></Button>
          )}
          {can(profile.role, 'maintenance.manage') && (
            <Button asChild variant="outline" className={canFinance ? '' : 'col-span-2 sm:col-span-1'}><Link href="/manutencao/nova"><Wrench /> Registrar manutenção</Link></Button>
          )}
        </div>
      </div>

      <section aria-label="Filtros do painel" className="mb-5 flex flex-wrap items-end gap-2 rounded-xl bg-card p-3 shadow-card ring-1 ring-foreground/10">
        {canFinance && <PeriodFilter period={period} presets={DASHBOARD_PRESETS} className="w-full sm:w-auto" />}
        <div className="grid min-w-0 flex-1 basis-44 gap-1.5">
          <span className="text-sm font-medium" aria-hidden>Veículo</span>
          <UrlSelect param="veiculo" label="Veículo" allLabel="Toda a frota" options={options.vehicles} />
        </div>
        <div className="grid min-w-0 flex-1 basis-44 gap-1.5">
          <span className="text-sm font-medium" aria-hidden>Motorista</span>
          <UrlSelect param="motorista" label="Motorista" allLabel="Todos os motoristas" options={options.drivers} />
        </div>
        {filtered && (
          <Button asChild variant="ghost" className="w-full sm:w-auto">
            <Link href={canFinance ? `/dashboard?${q}` : '/dashboard'}>Limpar filtros</Link>
          </Button>
        )}
      </section>

      <h2 className="sr-only">Situação da frota hoje</h2>
      <ul className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {stats.map(({ label, value, detail, href, icon: Icon }) => (
          <li key={label}>
            <Link href={href} className="flex h-full flex-col gap-1 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 transition-colors hover:bg-secondary">
              <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                {label}
                <Icon className="size-4 shrink-0 text-signal" aria-hidden />
              </span>
              <span className="font-heading text-3xl leading-none tabular-nums">{value}</span>
              <span className="text-xs text-muted-foreground">{detail}</span>
            </Link>
          </li>
        ))}
      </ul>

      {fin && s && c && (
        <>
          <section aria-labelledby="indicadores" className="mb-5">
            <div className="mb-3">
              <h2 id="indicadores" className="text-base font-semibold">Indicadores financeiros</h2>
              <p className="text-xs text-muted-foreground">
                {periodLabel(period)}{filterScope ? ` · ${filterScope}` : ' · toda a frota'}. Calculados no banco; cauções não entram como receita.
              </p>
            </div>
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <li>
                <StatCard label="Receita bruta contratada" value={formatBRL(c.rent + c.km_excess)}
                  detail={c.km_excess > 0 ? `aluguéis devidos, com ${formatBRL(c.km_excess)} de km excedente` : 'aluguéis devidos (competência)'} tone="signal" />
              </li>
              <li><StatCard label="Receita recebida" value={formatBRL(s.cash.received)} detail="pagamentos no período (caixa)" tone="positive" href={`/financeiro/recebimentos?${q}`} /></li>
              <li><StatCard label="Contas a receber" value={formatBRL(s.receivables.open)} detail="parcelas do período em aberto" href="/financeiro/receber?situacao=abertas" /></li>
              <li>
                <StatCard label="Inadimplência" value={pct(s.receivables.default_rate)} tone={s.receivables.overdue ? 'negative' : 'default'}
                  detail={`${formatBRL(s.receivables.overdue)} vencido (${s.receivables.overdue_count} ${s.receivables.overdue_count === 1 ? 'parcela' : 'parcelas'})`}
                  href="/financeiro/receber?situacao=vencidas" />
              </li>
              <li><StatCard label="Despesas de manutenção" value={formatBRL(c.maintenance)} detail={`${formatBRL(s.cash.maintenance_paid)} pagos no período`} href={`/manutencao?${q}${filters.vehicleId ? `&veiculo=${filters.vehicleId}` : ''}`} /></li>
              <li>
                <StatCard label="Outras despesas operacionais" value={formatBRL(c.expenses)}
                  detail={filters.driverId ? 'não se aplicam a um motorista' : `${formatBRL(s.cash.expenses_paid)} pagos no período`} href={`/financeiro/despesas?${q}`} />
              </li>
              <li className="col-span-2">
                <StatCard label="Resultado operacional (competência)" value={formatBRL(c.result)} tone={c.result < 0 ? 'negative' : 'positive'}
                  detail={`Caixa: ${formatBRL(s.cash.result)} · locação (receita − manutenção): ${formatBRL(c.rental_result)}`} />
              </li>
            </ul>
          </section>

          <section aria-label="Competência e caixa" className="mb-5 grid gap-3 md:grid-cols-2">
            <Card size="sm"><CardContent>
              <h3 className="mb-1 text-sm font-semibold text-signal">Competência</h3>
              <p className="mb-2 text-xs text-muted-foreground">Aluguéis pelo vencimento, manutenções pela data do serviço, despesas pela data da despesa.</p>
              <AmountRow label="Receita de locação (líquida de juros e descontos)" value={formatBRL(c.revenue)} />
              <AmountRow label="Manutenção" value={neg(c.maintenance)} />
              <AmountRow label="Resultado operacional de locação" value={formatBRL(c.rental_result)} strong />
              <AmountRow label="Outras despesas operacionais" value={neg(c.expenses)} />
              <AmountRow label="Resultado operacional geral" value={formatBRL(c.result)} strong />
            </CardContent></Card>
            <Card size="sm"><CardContent>
              <h3 className="mb-1 text-sm font-semibold text-signal">Caixa</h3>
              <p className="mb-2 text-xs text-muted-foreground">Dinheiro que efetivamente entrou e saiu no período (estornos excluídos).</p>
              <AmountRow label="Valores recebidos" value={formatBRL(s.cash.received)} />
              <AmountRow label="Manutenções pagas" value={neg(s.cash.maintenance_paid)} />
              <AmountRow label="Despesas pagas" value={neg(s.cash.expenses_paid)} />
              <AmountRow label="Resultado de caixa" value={formatBRL(s.cash.result)} strong />
              <AmountRow label="Cauções recebidas (fora do resultado)" value={formatBRL(s.deposits.received)} muted />
            </CardContent></Card>
          </section>

          <section aria-labelledby="graficos" className="mb-5">
            <h2 id="graficos" className="mb-3 text-base font-semibold">Gráficos</h2>
            <div className="grid gap-3 lg:grid-cols-2">
              <RevenueChart data={months} description={windowLabel} />
              <ExpensesChart data={months} description={windowLabel}
                operationalNote={filters.driverId ? `${windowLabel} · despesas operacionais não se aplicam a um motorista` : undefined} />
              <RevenueVsMaintenanceChart data={months} description={windowLabel} />
              <DefaultRateChart data={months} description={`${windowLabel} · saldo em atraso hoje das parcelas que venceram em cada mês`} />
              <VehicleProfitChart data={profitRows}
                description={`${periodLabel(period)} · resultado por competência${moving.length > 12 ? ` · 6 melhores e 6 piores de ${moving.length} veículos` : ''}`} />
              <ExpenseDistributionChart data={slices} description={`${periodLabel(period)} · por competência`} />
            </div>
          </section>

          <section aria-labelledby="ranking" className="mb-5 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 id="ranking" className="text-base font-semibold">Resultado por veículo</h2>
                <p className="text-xs text-muted-foreground">
                  Receita − manutenção − despesas do veículo, por competência. Toque em um veículo para abrir o demonstrativo.
                </p>
              </div>
              <Link href={`/relatorios?relatorio=veiculos&${q}${filters.vehicleId ? `&veiculo=${filters.vehicleId}` : ''}`} className="text-sm text-signal hover:underline">Exportar relatório</Link>
            </div>
            <VehicleRanking vehicles={fin.vehicles} hrefFor={(id) => `/veiculos/${id}?aba=financeiro&${q}`} />
          </section>
        </>
      )}

      <h2 className="mb-3 text-base font-semibold">Alertas{filterScope ? <span className="font-normal text-muted-foreground"> · {filterScope}</span> : null}</h2>
      <div className="grid gap-4 lg:grid-cols-3">
        <AlertCard
          icon={<Banknote className="size-4 text-signal" aria-hidden />}
          title="Pagamentos atrasados"
          description={overdue.count === 0
            ? 'Nenhuma parcela vencida sem pagamento.'
            : `${overdue.count} ${overdue.count === 1 ? 'parcela vencida' : 'parcelas vencidas'}${canFinance ? ` · ${formatBRL(overdue.total)} em aberto` : ''}`}
          footer={overdue.count > MAX_ALERTS && canFinance
            ? <Link href="/financeiro/receber?situacao=vencidas" className="text-sm text-signal hover:underline">Ver todas ({overdue.count})</Link>
            : null}
        >
          {overdue.items.length > 0 && (
            <ul className="grid gap-1">
              {overdue.items.map((r) => (
                <ItemLink key={r.id} href={canFinance ? '/financeiro/receber?situacao=vencidas' : `/locacoes/${r.rentalId}`}>
                  <span className="block truncate text-sm font-medium">{r.driver}</span>
                  <span className="block truncate text-xs text-muted-foreground">{r.vehicle}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2">
                    <StatusBadge label={`Venceu em ${formatDate(r.dueDate)}`} tone="negative" />
                    {canFinance && <span className="font-mono text-xs tabular-nums">{formatBRL(r.balance)}</span>}
                  </span>
                </ItemLink>
              ))}
            </ul>
          )}
        </AlertCard>

        <AlertCard
          icon={<KeyRound className="size-4 text-signal" aria-hidden />}
          title="Contratos próximos do vencimento"
          description={rentalAlerts.length === 0
            ? `Nenhuma locação terminando nos próximos ${alertDays} dias · ${rentals.running} em andamento.`
            : `${rentalAlerts.length} ${rentalAlerts.length === 1 ? 'locação termina' : 'locações terminam'} em até ${alertDays} dias`}
          footer={<Link href={rentalAlerts.length ? '/locacoes?situacao=terminando' : '/locacoes'} className="text-sm text-signal hover:underline">
            {rentalAlerts.length ? 'Ver locações terminando' : `Ver locações${rentals.preActive ? ` (${rentals.preActive} aguardando ativação)` : ''}`}
          </Link>}
        >
          {rentalAlerts.length > 0 && (
            <ul className="grid gap-1">
              {rentalAlerts.slice(0, MAX_ALERTS).map((r) => (
                <ItemLink key={r.id} href={`/locacoes/${r.id}`}>
                  <span className="block truncate text-sm font-medium">{r.driver}</span>
                  <span className="block truncate text-xs text-muted-foreground">{formatRentalNumber(r.number)} · {r.vehicle}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2">
                    <StatusBadge label={r.overdue ? 'Término previsto já passou' : 'Terminando'} tone={r.overdue ? 'negative' : 'warning'} />
                    <span className="font-mono text-xs text-muted-foreground">{formatDate(r.expectedEnd)}</span>
                  </span>
                </ItemLink>
              ))}
            </ul>
          )}
        </AlertCard>

        <AlertCard
          icon={<AlertTriangle className="size-4 text-signal" aria-hidden />}
          title="Vencimentos"
          description={alerts.length === 0
            ? `Nenhuma CNH, seguro, IPVA ou licenciamento vencido ou vencendo em ${alertDays} dias.`
            : `${expired ? `${expired} vencido${expired === 1 ? '' : 's'} · ` : ''}${alerts.length - expired} vencendo em até ${alertDays} dias`}
          footer={alerts.length > MAX_ALERTS ? (
            <div className="flex flex-wrap gap-2 text-sm">
              <Link href="/veiculos?situacao=docs_vencidos" className="text-signal hover:underline">Veículos com documentos vencidos</Link>
              <span className="text-muted-foreground" aria-hidden>·</span>
              <Link href="/motoristas?situacao=cnh_vencida" className="text-signal hover:underline">CNHs vencidas</Link>
            </div>
          ) : null}
        >
          {alerts.length > 0 && (
            <>
              <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {docCounts.map((d) => <span key={d.item}>{d.item}: <span className="font-semibold text-foreground">{d.n}</span></span>)}
              </p>
              <ul className="grid gap-1">
                {alerts.slice(0, MAX_ALERTS).map((a) => (
                  <ItemLink key={a.key} href={a.href}>
                    <span className="block truncate text-sm font-medium">{a.subject}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <ExpiryBadge label={a.item} date={a.date} today={today} alertDays={alertDays} />
                      <span className="font-mono text-xs text-muted-foreground">{formatDate(a.date)}</span>
                    </span>
                  </ItemLink>
                ))}
              </ul>
            </>
          )}
        </AlertCard>

        <AlertCard
          icon={<Wrench className="size-4 text-signal" aria-hidden />}
          title="Veículos em manutenção"
          description={inMaintenance.length === 0 ? 'Nenhum veículo em manutenção ou indisponível.' : `${inMaintenance.length} fora de operação`}
          footer={inMaintenance.length > MAX_ALERTS ? <Link href="/veiculos?situacao=em_manutencao" className="text-sm text-signal hover:underline">Ver todos</Link> : null}
        >
          {inMaintenance.length > 0 && (
            <ul className="grid gap-1">
              {inMaintenance.slice(0, MAX_ALERTS).map((v) => (
                <ItemLink key={v.id} href={`/veiculos/${v.id}`}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{v.label}</span>
                      <span className="block font-mono text-xs text-muted-foreground">{v.plate}</span>
                    </span>
                    <StatusBadge label={VEHICLE_STATUS[v.status].label} tone={VEHICLE_STATUS[v.status].tone} />
                  </span>
                </ItemLink>
              ))}
            </ul>
          )}
        </AlertCard>

        <AlertCard
          icon={<CheckCircle2 className="size-4 text-signal" aria-hidden />}
          title="Disponíveis para locação"
          description={available.length === 0 ? 'Nenhum veículo disponível agora.' : `${available.length} ${available.length === 1 ? 'veículo pronto' : 'veículos prontos'} para locar`}
          footer={available.length > 0 && can(profile.role, 'rentals.manage')
            ? <Link href="/locacoes/nova" className="text-sm text-signal hover:underline">Nova locação</Link>
            : null}
        >
          {available.length > 0 && (
            <ul className="grid gap-1">
              {available.slice(0, MAX_ALERTS).map((v) => (
                <ItemLink key={v.id} href={`/veiculos/${v.id}`}>
                  <span className="block truncate text-sm font-medium">{v.label}</span>
                  <span className="block font-mono text-xs text-muted-foreground">{v.plate}</span>
                </ItemLink>
              ))}
              {available.length > MAX_ALERTS && (
                <li><Link href="/veiculos?situacao=disponivel" className="inline-flex min-h-11 items-center px-2 text-sm text-signal hover:underline">Ver todos ({available.length})</Link></li>
              )}
            </ul>
          )}
        </AlertCard>

        {maintAlerts.length > 0 && (
          <AlertCard
            icon={<Wrench className="size-4 text-signal" aria-hidden />}
            title="Manutenção preventiva"
            description={`${maintAlerts.filter((a) => a.state === 'vencida').length} vencida(s) e ${maintAlerts.filter((a) => a.state === 'proxima').length} próxima(s), por quilometragem ou prazo.`}
            footer={maintAlerts.length > 5 ? <Link href="/manutencao" className="text-sm text-signal hover:underline">Ver todos os alertas ({maintAlerts.length})</Link> : null}
          >
            <MaintenanceAlerts alerts={maintAlerts} limit={5} />
          </AlertCard>
        )}

        {isAdmin && pending > 0 && (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base font-semibold">Configuração inicial</CardTitle>
              <CardDescription>
                {`${pending} ${pending === 1 ? 'item pendente' : 'itens pendentes'} para emitir contratos e recibos com os dados da empresa.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={steps.length - pending} aria-label="Progresso da configuração">
                <div className="h-full rounded-full bg-signal transition-all" style={{ width: `${((steps.length - pending) / steps.length) * 100}%` }} />
              </div>
              <ul className="grid gap-1">
                {steps.map((step) => (
                  <li key={step.label}>
                    <Link href={step.href} className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-secondary">
                      {step.done ? (
                        <CheckCircle2 className="size-5 shrink-0 text-positive" aria-label="Concluído" />
                      ) : (
                        <Circle className="size-5 shrink-0 text-muted-foreground" aria-label="Pendente" />
                      )}
                      <span className={step.done ? 'flex-1 text-muted-foreground' : 'flex-1'}>{step.label}</span>
                      {!step.done && <ChevronRight className="size-4 text-muted-foreground" aria-hidden />}
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  )
}
