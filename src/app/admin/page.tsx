import type { Metadata } from 'next'
import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { StatCard } from '@/components/finance/stat-card'
import { ForecastRevenueChart, ReceivedChart } from '@/components/platform/platform-charts'
import { formatDate, formatDateTime, formatMonthYear } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { getPlatformOverview } from '@/modules/platform/queries'

export const metadata: Metadata = { title: 'Visão geral' }

const monthLabel = (iso: string) => formatMonthYear(`${iso.slice(0, 7)}-15`)

export default async function PlatformOverviewPage() {
  const o = await getPlatformOverview(6)
  const n = (k: keyof typeof o.by_state) => o.by_state[k] ?? 0
  const paying = n('em_dia') + n('atrasada')
  const nextMonth = o.forecast[1] ?? o.forecast[0]

  return (
    <>
      <PageHeader eyebrow="Plataforma" title="Visão geral" description={`Situação das locadoras e da receita em ${formatDate(o.today)}.`} />

      <section aria-label="Locadoras" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Locadoras cadastradas" value={String(o.tenants)} detail={`${o.signups_30d} novas nos últimos 30 dias`} href="/admin/locadoras" />
        <StatCard label="Em teste gratuito" value={String(n('teste'))} tone="signal" detail={`${n('teste_expirado')} com teste encerrado sem pagamento`} href="/admin/locadoras?situacao=teste" />
        <StatCard label="Pagantes em dia" value={String(n('em_dia'))} tone="positive" detail={`${n('isenta')} isenta(s)`} href="/admin/locadoras?situacao=em_dia" />
        <StatCard label="Atrasadas ou bloqueadas" value={String(o.overdue_tenants)} tone={o.overdue_tenants ? 'negative' : 'default'}
          detail={`${n('atrasada')} na tolerância · ${n('bloqueada')} bloqueada(s)`} href="/admin/locadoras?situacao=inadimplentes" />
      </section>

      <section aria-label="Receita" className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Receita recorrente mensal" value={formatBRL(o.mrr)} detail={`${paying} locadora(s) pagante(s)`} />
        <StatCard label="Recebido no mês" value={formatBRL(o.received_month)} tone="positive" detail={`${formatBRL(o.received_12m)} em 12 meses`} />
        <StatCard label="Mensalidades em atraso" value={formatBRL(o.overdue_amount)} tone={o.overdue_amount ? 'negative' : 'default'} detail="Vencimentos não pagos até hoje" />
        <StatCard label={`Previsão para ${nextMonth ? monthLabel(nextMonth.month) : 'o próximo mês'}`}
          value={formatBRL(nextMonth?.renewals ?? 0)} detail={`+ ${formatBRL(nextMonth?.trials ?? 0)} se os testes virarem assinatura`} />
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <ReceivedChart data={o.received_series.map((r) => ({ month: monthLabel(r.month), amount: Number(r.amount) }))} />
        <ForecastRevenueChart data={o.forecast.map((r) => ({ month: monthLabel(r.month), renewals: Number(r.renewals), trials: Number(r.trials) }))} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10" aria-labelledby="testes-terminando">
          <h2 id="testes-terminando" className="text-sm font-semibold">Testes terminando (3 dias)</h2>
          {o.trials_ending.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nenhum teste termina nos próximos 3 dias.</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {o.trials_ending.map((t) => (
                <li key={t.id}>
                  <Link href={`/admin/locadoras/${t.id}`} className="flex items-center justify-between gap-3 rounded-lg bg-secondary/60 px-3 py-2.5 text-sm hover:bg-secondary">
                    <span className="min-w-0 truncate">{t.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDateTime(t.trial_ends_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10" aria-labelledby="vencendo">
          <h2 id="vencendo" className="text-sm font-semibold">Mensalidades vencendo (7 dias)</h2>
          {o.due_soon.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nenhuma mensalidade vence nos próximos 7 dias.</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {o.due_soon.map((t) => (
                <li key={t.id}>
                  <Link href={`/admin/locadoras/${t.id}`} className="flex items-center justify-between gap-3 rounded-lg bg-secondary/60 px-3 py-2.5 text-sm hover:bg-secondary">
                    <span className="min-w-0 truncate">{t.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">pago até {formatDate(t.paid_until)} · {formatBRL(t.price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
