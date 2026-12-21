import type { Metadata } from 'next'
import Link from 'next/link'
import { AlertTriangle, Car, CarFront, CheckCircle2, ChevronRight, Circle, KeyRound, Plus, Users, Wrench } from 'lucide-react'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { TZDate } from '@date-fns/tz'
import { requirePermission } from '@/lib/auth/session'
import { can, ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/auth/permissions'
import { createClient } from '@/lib/supabase/server'
import { formatDate, greeting, TIMEZONE, todayISO } from '@/lib/br/date'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ExpiryBadge } from '@/components/common/expiry-badge'
import { StatusBadge } from '@/components/common/status-badge'
import { formatRentalNumber } from '@/lib/rentals'
import { getOperationalOverview } from '@/modules/dashboard/queries'
import { AmountRow } from '@/components/finance/stat-card'
import { MaintenanceAlerts } from '@/components/maintenance/maintenance-alerts'
import { formatBRL } from '@/lib/br/money'
import { presetRange } from '@/lib/periods'
import { getFinanceSummary } from '@/modules/finance/queries'
import { getMaintenanceAlerts } from '@/modules/maintenance/records-queries'

export const metadata: Metadata = { title: 'Painel' }

type SetupStep = { label: string; done: boolean; href: string }

const MAX_ALERTS = 8

export default async function DashboardPage() {
  const profile = await requirePermission('dashboard.view')
  const supabase = await createClient()
  const isAdmin = can(profile.role, 'settings.company')

  const canFinance = can(profile.role, 'finance.view')
  const [overview, setup, maintAlerts, month] = await Promise.all([
    getOperationalOverview(),
    isAdmin
      ? Promise.all([
          supabase.from('company_settings').select('*').eq('id', 1).single(),
          supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('active', true),
        ])
      : null,
    getMaintenanceAlerts(),
    canFinance ? getFinanceSummary(presetRange('mes', todayISO())) : Promise.resolve(null),
  ])

  let steps: SetupStep[] = []
  if (setup) {
    const [{ data: company }, { count: usersCount }] = setup
    steps = [
      { label: 'Razão social e CNPJ', done: Boolean(company?.legal_name && company?.cnpj), href: '/configuracoes/empresa' },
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

  const { fleet, fleetTotal, drivers, alerts, today, alertDays, rentalAlerts, rentals } = overview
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
  ]
  const expired = alerts.filter((a) => a.state === 'vencida').length

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[0.68rem] tracking-[0.25em] text-gold uppercase">{todayLabel}</p>
          <h1 className="mt-1 text-2xl md:text-[1.75rem]">
            {greeting()}, {firstName}
          </h1>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          {can(profile.role, 'rentals.manage') && (
            <Button asChild className="col-span-2 sm:col-span-1"><Link href="/locacoes/nova"><Plus /> Nova locação</Link></Button>
          )}
          <Button asChild variant="outline"><Link href="/motoristas/novo"><Plus /> Novo motorista</Link></Button>
          <Button asChild variant="outline"><Link href="/veiculos/novo"><Plus /> Novo veículo</Link></Button>
        </div>
      </div>

      <ul className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {stats.map(({ label, value, detail, href, icon: Icon }, i) => (
          <li key={label} className={i === 0 ? 'col-span-2 md:col-span-1' : undefined}>
            <Link href={href} className="flex h-full flex-col gap-1 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 transition-colors hover:bg-secondary">
              <span className="flex items-center justify-between text-xs text-muted-foreground">
                {label}
                <Icon className="size-4 text-gold" aria-hidden />
              </span>
              <span className="font-heading text-3xl leading-none tabular-nums">{value}</span>
              <span className="text-xs text-muted-foreground">{detail}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <AlertTriangle className="size-4 text-gold" aria-hidden /> Vencimentos
            </CardTitle>
            <CardDescription>
              {alerts.length === 0
                ? `Nenhum documento vencido ou vencendo nos próximos ${alertDays} dias.`
                : `${expired ? `${expired} vencido${expired === 1 ? '' : 's'} · ` : ''}${alerts.length - expired} vencendo em até ${alertDays} dias`}
            </CardDescription>
          </CardHeader>
          {alerts.length > 0 && (
            <CardContent>
              <ul className="grid gap-1">
                {alerts.slice(0, MAX_ALERTS).map((a) => (
                  <li key={a.key}>
                    <Link href={a.href} className="flex min-h-12 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-secondary">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{a.subject}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <ExpiryBadge label={a.item} date={a.date} today={today} alertDays={alertDays} />
                          <span className="font-mono text-xs text-muted-foreground">{formatDate(a.date)}</span>
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
              {alerts.length > MAX_ALERTS && (
                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                  <Link href="/veiculos?situacao=docs_vencidos" className="text-gold hover:underline">Veículos com documentos vencidos</Link>
                  <span className="text-muted-foreground" aria-hidden>·</span>
                  <Link href="/motoristas?situacao=cnh_vencida" className="text-gold hover:underline">CNHs vencidas</Link>
                </div>
              )}
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <KeyRound className="size-4 text-gold" aria-hidden /> Locações
            </CardTitle>
            <CardDescription>
              {`${rentals.running} em andamento${rentals.preActive ? ` · ${rentals.preActive} aguardando ativação` : ''}`}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {rentals.overdueInstallments > 0 && (
              <p className="rounded-lg bg-negative/10 px-3 py-2 text-sm text-negative">
                {rentals.overdueInstallments} {rentals.overdueInstallments === 1 ? 'parcela vencida' : 'parcelas vencidas'} sem pagamento registrado
              </p>
            )}
            {rentalAlerts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma locação terminando nos próximos {alertDays} dias.</p>
            ) : (
              <ul className="grid gap-1">
                {rentalAlerts.slice(0, MAX_ALERTS).map((r) => (
                  <li key={r.id}>
                    <Link href={`/locacoes/${r.id}`} className="flex min-h-12 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-secondary">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.driver}</span>
                        <span className="block truncate text-xs text-muted-foreground">{formatRentalNumber(r.number)} · {r.vehicle}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-2">
                          <StatusBadge label={r.overdue ? 'Término previsto já passou' : 'Terminando'} tone={r.overdue ? 'negative' : 'warning'} />
                          <span className="font-mono text-xs text-muted-foreground">{formatDate(r.expectedEnd)}</span>
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link href={rentalAlerts.length ? '/locacoes?situacao=terminando' : '/locacoes'} className="text-sm text-gold hover:underline">
              {rentalAlerts.length ? 'Ver locações terminando' : 'Ver locações'}
            </Link>
          </CardContent>
        </Card>

        {month && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-semibold">Financeiro do mês</CardTitle>
              <CardDescription>Competência pelos vencimentos; caixa pelos pagamentos.</CardDescription>
            </CardHeader>
            <CardContent>
              <AmountRow label="Receita do mês" value={formatBRL(month.competence.revenue)} />
              <AmountRow label="Recebido no mês" value={formatBRL(month.cash.received)} />
              <AmountRow label={`Vencido no mês (${month.receivables.overdue_count})`} value={formatBRL(month.receivables.overdue)} />
              <AmountRow label="Resultado operacional" value={formatBRL(month.competence.result)} strong />
              <Link href="/financeiro" className="mt-3 inline-flex items-center gap-1 text-sm text-gold hover:underline">Abrir financeiro <ChevronRight className="size-4" aria-hidden /></Link>
            </CardContent>
          </Card>
        )}

        {maintAlerts.length > 0 && (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-semibold"><Wrench className="size-4 text-gold" aria-hidden /> Manutenção preventiva</CardTitle>
              <CardDescription>
                {maintAlerts.filter((a) => a.state === 'vencida').length} vencida(s) e {maintAlerts.filter((a) => a.state === 'proxima').length} próxima(s), por quilometragem ou prazo.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <MaintenanceAlerts alerts={maintAlerts} limit={5} />
              {maintAlerts.length > 5 && <Link href="/manutencao" className="mt-3 inline-block text-sm text-gold hover:underline">Ver todos os alertas ({maintAlerts.length})</Link>}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base font-semibold">Seu acesso</CardTitle>
            <CardDescription>{profile.email}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            <p className="font-mono text-xs tracking-widest text-gold uppercase">{ROLE_LABELS[profile.role]}</p>
            <p className="text-sm text-muted-foreground">{ROLE_DESCRIPTIONS[profile.role]}</p>
          </CardContent>
        </Card>

        {isAdmin && pending > 0 && (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base font-semibold">Configuração inicial</CardTitle>
              <CardDescription>
                {`${pending} ${pending === 1 ? 'item pendente' : 'itens pendentes'} para emitir contratos e recibos com os dados da Vetta.`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={steps.length - pending} aria-label="Progresso da configuração">
                <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${((steps.length - pending) / steps.length) * 100}%` }} />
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

      <p className="mt-6 text-sm text-muted-foreground">
        Gráficos de receita, ocupação e rentabilidade por veículo entram neste painel na Fase 6.
      </p>
    </>
  )
}
