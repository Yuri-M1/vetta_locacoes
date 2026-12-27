import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { StatCard } from '@/components/finance/stat-card'
import { StatusBadge } from '@/components/common/status-badge'
import { ReversePaymentButton, TenantActions } from '@/components/platform/tenant-actions'
import { formatDate, formatDateTime, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { ROLE_LABELS } from '@/lib/auth/permissions'
import { PAYMENT_METHODS } from '@/schemas/platform'
import { getPlatformTenant } from '@/modules/platform/queries'
import { SUBSCRIPTION_STATE_LABELS, SUBSCRIPTION_STATE_TONES } from '@/modules/tenants/subscription'

export const metadata: Metadata = { title: 'Locadora' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const methodLabel = (m: string) => PAYMENT_METHODS.find((x) => x.value === m)?.label ?? m
const brDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

export default async function PlatformTenantPage({ params }: PageProps<'/admin/locadoras/[id]'>) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const t = await getPlatformTenant(id)
  if (!t) notFound()
  const c = t.counts

  return (
    <>
      <Link href="/admin/locadoras" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Locadoras
      </Link>
      <PageHeader eyebrow="Locadora" title={t.name}
        description={`${t.owner_email ?? 'Sem responsável'} · cadastrada em ${formatDate(t.created_at)}`}
        actions={<StatusBadge label={SUBSCRIPTION_STATE_LABELS[t.state]} tone={SUBSCRIPTION_STATE_TONES[t.state]} className="h-7 text-sm" />} />

      <TenantActions tenantId={t.id} today={todayISO()} name={t.name} price={t.effective_price} customPrice={t.price_per_vehicle}
        defaultPrice={t.default_price} trialEndsOn={brDay(t.trial_ends_at)} billingExempt={t.billing_exempt} notes={t.notes}
        suspended={t.suspended_at !== null} />

      {t.suspended_at && (
        <p className="mt-4 rounded-xl bg-warning/10 p-3 text-sm">Suspensa em {formatDateTime(t.suspended_at)}: {t.suspended_reason}</p>
      )}

      <section aria-label="Assinatura" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Mensalidade" value={t.billing_exempt ? 'Isenta' : formatBRL(t.effective_price)}
          detail={`${t.billable_vehicles} veículo(s) × ${formatBRL(t.price_per_vehicle ?? t.default_price)}${t.price_per_vehicle !== null ? ` (negociado; padrão ${formatBRL(t.default_price)})` : ''}`} />
        <StatCard label="Teste gratuito" value={formatDate(t.trial_ends_at)} detail={`Até ${formatDateTime(t.trial_ends_at)}`} />
        <StatCard label="Pago até" value={t.paid_until ? formatDate(t.paid_until) : '—'} tone={t.paid_until ? 'positive' : 'default'}
          detail={`Tolerância de ${t.grace_days} dia(s) após o vencimento`} />
        <StatCard label="Origem" value={t.signup_source === 'cadastro' ? 'Cadastro' : t.signup_source === 'legado' ? 'Legado' : 'Plataforma'} />
      </section>

      <section aria-label="Uso" className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Veículos" value={String(c.vehicles)} />
        <StatCard label="Motoristas" value={String(c.drivers)} />
        <StatCard label="Locações ativas" value={String(c.active_rentals)} detail={`${c.rentals} no total`} />
        <StatCard label="Contratos" value={String(c.contracts)} detail={`${c.inspections} vistoria(s) · ${c.simulations} simulação(ões)`} />
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10" aria-labelledby="pagamentos">
          <h2 id="pagamentos" className="text-sm font-semibold">Pagamentos</h2>
          {t.payments.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nenhum pagamento registrado.</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {t.payments.map((pay) => (
                <li key={pay.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/60 px-3 py-2.5 text-sm ${pay.reversed_at ? 'opacity-60' : ''}`}>
                  <div className="min-w-0">
                    <p className="font-mono tabular-nums">
                      {formatBRL(pay.amount)} <span className="font-sans text-xs text-muted-foreground">· {methodLabel(pay.method)} em {formatDate(pay.paid_on)}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Período {formatDate(pay.period_start)} a {formatDate(pay.period_end)} ({pay.months} {pay.months === 1 ? 'mês' : 'meses'})
                      {pay.notes ? ` · ${pay.notes}` : ''}
                    </p>
                    {pay.reversed_at && <p className="text-xs text-negative">Estornado: {pay.reversal_reason}</p>}
                  </div>
                  {!pay.reversed_at && <ReversePaymentButton tenantId={t.id} paymentId={pay.id} />}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10" aria-labelledby="usuarios">
          <h2 id="usuarios" className="text-sm font-semibold">Usuários</h2>
          <ul className="mt-3 grid gap-2">
            {t.users.map((u) => (
              <li key={u.id} className="rounded-lg bg-secondary/60 px-3 py-2.5 text-sm">
                <p className="flex items-center justify-between gap-2">
                  <span className="truncate">{u.full_name}</span>
                  <span className="shrink-0 font-mono text-[0.65rem] tracking-widest text-signal uppercase">
                    {ROLE_LABELS[u.role as keyof typeof ROLE_LABELS] ?? u.role}{u.active ? '' : ' · inativo'}
                  </span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {u.email} · {u.last_sign_in_at ? `último acesso ${formatDateTime(u.last_sign_in_at)}` : 'nunca entrou'}
                </p>
              </li>
            ))}
          </ul>
          {t.notes && (
            <>
              <h2 className="mt-5 text-sm font-semibold">Anotações internas</h2>
              <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{t.notes}</p>
            </>
          )}
        </section>
      </div>
    </>
  )
}
