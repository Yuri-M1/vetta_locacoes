import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, Plus, UserPlus, Users } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { countPendingLeads } from '@/modules/driver-leads/queries'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/common/empty-state'
import { ExpiryBadge } from '@/components/common/expiry-badge'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { StatusBadge } from '@/components/common/status-badge'
import { formatCpf } from '@/lib/br/cpf'
import { formatDate } from '@/lib/br/date'
import { formatPhone } from '@/lib/br/phone'
import { DRIVER_APPS, DRIVER_STATUS, type DriverApp } from '@/lib/labels'
import { firstParam } from '@/lib/search'
import { DRIVER_FILTERS, listDrivers, PAGE_SIZE } from '@/modules/drivers/queries'

export const metadata: Metadata = { title: 'Motoristas' }

export default async function DriversPage({ searchParams }: PageProps<'/motoristas'>) {
  const profile = await requirePermission('drivers.manage')
  const canLeads = can(profile.role, 'drivers.leads')
  const sp = await searchParams
  const q = firstParam(sp.q)
  const filter = firstParam(sp.situacao)
  const page = parsePage(sp.pagina)
  const [{ drivers, total, today, alertDays }, pendingLeads] = await Promise.all([
    listDrivers({ q, filter, page }),
    canLeads ? countPendingLeads() : Promise.resolve(0),
  ])
  const filtered = Boolean(q || filter)

  return (
    <>
      <PageHeader
        title="Motoristas"
        description={`${total} ${total === 1 ? 'motorista' : 'motoristas'}${filtered ? (total === 1 ? ' encontrado' : ' encontrados') : (total === 1 ? ' cadastrado' : ' cadastrados')}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {canLeads && (
              <Button asChild variant="outline">
                <Link href="/motoristas/interessados" data-testid="leads-link">
                  <UserPlus /> Interessados
                  {pendingLeads > 0 && <span className="ml-1 rounded-full bg-signal px-1.5 text-xs font-bold text-asphalt tabular-nums">{pendingLeads}</span>}
                </Link>
              </Button>
            )}
            <Button asChild><Link href="/motoristas/novo"><Plus /> Novo motorista</Link></Button>
          </div>
        }
      />
      <ListToolbar placeholder="Buscar por nome ou CPF" filters={[...DRIVER_FILTERS]} />

      {drivers.length === 0 ? (
        <EmptyState
          icon={Users}
          title={filtered ? 'Nenhum motorista encontrado' : 'Nenhum motorista cadastrado'}
          description={filtered ? 'Ajuste a busca ou os filtros.' : 'Cadastre o primeiro motorista para começar.'}
          action={!filtered && <Button asChild><Link href="/motoristas/novo"><Plus /> Novo motorista</Link></Button>}
        />
      ) : (
        <>
          {/* Celular: cartões */}
          <ul className="grid gap-2 md:hidden">
            {drivers.map((d) => (
              <li key={d.id}>
                <Link href={`/motoristas/${d.id}`} className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 active:bg-secondary">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate font-semibold">{d.full_name}</p>
                      <StatusBadge {...DRIVER_STATUS[d.status]} />
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">{formatCpf(d.cpf)} · {formatPhone(d.mobile_phone)}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <ExpiryBadge label="CNH" date={d.cnh_expiry_date} today={today} alertDays={alertDays} />
                    </div>
                  </div>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>

          {/* Desktop: tabela */}
          <div className="hidden overflow-hidden rounded-xl bg-card shadow-card ring-1 ring-foreground/10 md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Nome</th>
                  <th className="px-4 py-3 font-medium">CPF</th>
                  <th className="px-4 py-3 font-medium">Celular</th>
                  <th className="px-4 py-3 font-medium">CNH</th>
                  <th className="px-4 py-3 font-medium">Aplicativos</th>
                  <th className="px-4 py-3 font-medium">Situação</th>
                </tr>
              </thead>
              <tbody>
                {drivers.map((d) => (
                  <tr key={d.id} className="border-b border-border/60 last:border-0 hover:bg-secondary/60">
                    <td className="px-4 py-3">
                      <Link href={`/motoristas/${d.id}`} className="font-semibold hover:text-signal">{d.full_name}</Link>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{formatCpf(d.cpf)}</td>
                    <td className="px-4 py-3">{formatPhone(d.mobile_phone)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <span className="text-xs text-muted-foreground">{d.cnh_category} · {formatDate(d.cnh_expiry_date)}</span>
                        <ExpiryBadge label="CNH" date={d.cnh_expiry_date} today={today} alertDays={alertDays} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">{d.apps.map((a) => DRIVER_APPS[a as DriverApp] ?? a).join(', ') || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge {...DRIVER_STATUS[d.status]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/motoristas" params={{ q, situacao: filter }} />
        </>
      )}
    </>
  )
}
