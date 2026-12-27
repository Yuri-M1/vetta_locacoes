import type { Metadata } from 'next'
import Link from 'next/link'
import { Building2, ChevronRight } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { ListToolbar } from '@/components/common/list-toolbar'
import { StatusBadge } from '@/components/common/status-badge'
import { EmptyState } from '@/components/common/empty-state'
import { formatDate, formatDateTime } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { firstParam, normalizeSearch } from '@/lib/search'
import { getPlatformTenants, type PlatformTenantRow } from '@/modules/platform/queries'
import { SUBSCRIPTION_STATE_LABELS, SUBSCRIPTION_STATE_TONES } from '@/modules/tenants/subscription'

export const metadata: Metadata = { title: 'Locadoras' }

const FILTERS = [
  { value: 'teste', label: 'Em teste' },
  { value: 'teste_expirado', label: 'Teste encerrado' },
  { value: 'em_dia', label: 'Em dia' },
  { value: 'inadimplentes', label: 'Atrasadas e bloqueadas' },
  { value: 'suspensa', label: 'Suspensas' },
  { value: 'isenta', label: 'Isentas' },
]

function matches(t: PlatformTenantRow, filter: string | undefined, q: string) {
  if (filter === 'inadimplentes' ? !['atrasada', 'bloqueada'].includes(t.state) : filter && t.state !== filter) return false
  return !q || normalizeSearch(`${t.name} ${t.owner_email ?? ''}`).includes(q)
}

/** Vencimento relevante: fim do teste (sem pagamento) ou último dia pago. */
function dueText(t: PlatformTenantRow) {
  if (t.billing_exempt) return 'Isenta'
  if (t.paid_until) return `Pago até ${formatDate(t.paid_until)}`
  return `Teste até ${formatDateTime(t.trial_ends_at)}`
}

export default async function PlatformTenantsPage({ searchParams }: PageProps<'/admin/locadoras'>) {
  const params = await searchParams
  const filter = firstParam(params.situacao)
  const q = normalizeSearch(firstParam(params.q) ?? '')
  const all = await getPlatformTenants()
  const rows = all.filter((t) => matches(t, filter, q))

  return (
    <>
      <PageHeader eyebrow="Plataforma" title="Locadoras" description={`${all.length} cadastrada(s). Contagens atuais de cada locadora.`} />
      <ListToolbar placeholder="Buscar por locadora ou e-mail" filters={FILTERS} allLabel="Todas" />
      {rows.length === 0 ? (
        <EmptyState icon={Building2} title="Nenhuma locadora encontrada" description="Ajuste a busca ou o filtro." />
      ) : (
        <>
          {/* Celular: cartões */}
          <ul className="grid gap-3 lg:hidden">
            {rows.map((t) => (
              <li key={t.id}>
                <Link href={`/admin/locadoras/${t.id}`} className="block rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 hover:bg-secondary">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{t.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{t.owner_email ?? '—'}</p>
                    </div>
                    <StatusBadge label={SUBSCRIPTION_STATE_LABELS[t.state]} tone={SUBSCRIPTION_STATE_TONES[t.state]} />
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{dueText(t)}</p>
                  <dl className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                    {[['Veículos', t.vehicles], ['Motoristas', t.drivers], ['Locações', t.active_rentals], ['Usuários', t.users]].map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-secondary/60 py-2">
                        <dd className="font-mono text-base tabular-nums">{v}</dd>
                        <dt className="text-muted-foreground">{k}</dt>
                      </div>
                    ))}
                  </dl>
                </Link>
              </li>
            ))}
          </ul>

          {/* Computador: tabela */}
          <div className="hidden overflow-x-auto rounded-xl bg-card shadow-card ring-1 ring-foreground/10 lg:block">
            <table className="w-full text-sm">
              <caption className="sr-only">Locadoras cadastradas</caption>
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th scope="col" className="px-4 py-3 text-left font-medium">Locadora</th>
                  <th scope="col" className="px-3 py-3 text-left font-medium">Situação</th>
                  <th scope="col" className="px-3 py-3 text-left font-medium">Vencimento</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Mensalidade</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Veículos</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Motoristas</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Locações ativas</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Usuários</th>
                  <th scope="col" className="px-3 py-3 text-left font-medium">Último acesso</th>
                  <th scope="col" className="w-8"><span className="sr-only">Abrir</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="border-b border-border last:border-0 hover:bg-secondary/50">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <Link href={`/admin/locadoras/${t.id}`} className="font-medium hover:text-signal">{t.name}</Link>
                      <span className="block text-xs text-muted-foreground">{t.owner_email ?? '—'} · desde {formatDate(t.created_at)}</span>
                    </th>
                    <td className="px-3 py-3"><StatusBadge label={SUBSCRIPTION_STATE_LABELS[t.state]} tone={SUBSCRIPTION_STATE_TONES[t.state]} /></td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">
                      {dueText(t)}
                      {t.overdue_amount > 0 && <span className="block text-negative">{formatBRL(t.overdue_amount)} em atraso</span>}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {t.billing_exempt ? '—' : formatBRL(t.monthly_price)}
                      {t.custom_price && !t.billing_exempt && <span className="block text-[0.65rem] text-muted-foreground">negociado</span>}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{t.vehicles}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{t.drivers}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{t.active_rentals}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">{t.users}</td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">{t.last_sign_in_at ? formatDateTime(t.last_sign_in_at) : 'Nunca'}</td>
                    <td className="pr-3"><ChevronRight className="size-4 text-muted-foreground" aria-hidden /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}
