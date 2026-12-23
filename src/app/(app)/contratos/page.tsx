import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, FileSignature } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate } from '@/lib/br/date'
import { formatPlate } from '@/lib/br/vehicle'
import { CONTRACT_STATUS } from '@/lib/labels'
import { firstParam } from '@/lib/search'
import { contractCounts, CONTRACTS_PAGE_SIZE, listContracts, type ContractFilter } from '@/modules/contracts/queries'
import { formatContractNumber } from '@/modules/contracts/template'

export const metadata: Metadata = { title: 'Contratos' }

const FILTERS = [
  { value: 'pendentes', label: 'Aguardando assinatura' },
  { value: 'assinados', label: 'Assinados' },
  { value: 'cancelados', label: 'Cancelados' },
]

function lastEvent(c: { status: string; current: { generated_at: string; sent_at: string | null; signed_on: string | null } | null }) {
  if (!c.current) return ''
  if (c.current.signed_on) return `Assinado em ${formatDate(c.current.signed_on)}`
  if (c.current.sent_at) return `Enviado em ${formatDate(c.current.sent_at)}`
  return `Gerado em ${formatDate(c.current.generated_at)}`
}

export default async function ContractsPage({ searchParams }: PageProps<'/contratos'>) {
  await requirePermission('contracts.manage')
  const sp = await searchParams
  const q = firstParam(sp.q)
  const raw = firstParam(sp.situacao)
  const filter: ContractFilter = raw === 'pendentes' || raw === 'assinados' || raw === 'cancelados' ? raw : 'todos'
  const page = parsePage(sp.pagina)
  const [{ rows, total }, counts] = await Promise.all([listContracts({ q, filter, page }), contractCounts()])
  const filtered = Boolean(q || filter !== 'todos')

  return (
    <>
      <PageHeader
        title="Contratos"
        description={`${total} ${total === 1 ? 'contrato' : 'contratos'}${filtered ? (total === 1 ? ' encontrado' : ' encontrados') : ''}`}
      />
      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: 'Gerados, não enviados', value: counts.generated },
          { label: 'Aguardando assinatura', value: counts.waiting },
          { label: 'Assinados', value: counts.signed },
        ].map((s) => (
          <div key={s.label} className="rounded-xl bg-card p-3 shadow-card ring-1 ring-foreground/10 sm:p-4">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className="font-mono text-xl font-semibold">{s.value}</p>
          </div>
        ))}
      </div>
      <ListToolbar placeholder="Buscar por motorista, placa ou número" filters={FILTERS} />
      {rows.length === 0 ? (
        <EmptyState
          icon={FileSignature}
          title={filtered ? 'Nenhum contrato encontrado' : 'Nenhum contrato gerado'}
          description={filtered ? 'Ajuste a busca ou os filtros.' : 'O contrato é gerado automaticamente ao cadastrar uma locação (aba Contrato da locação).'}
        />
      ) : (
        <>
          <ul className="grid gap-2 md:hidden">
            {rows.map((c) => (
              <li key={c.id}>
                <Link href={`/locacoes/${c.rental_id}?aba=contrato`} className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 active:bg-secondary">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate font-semibold">{c.driver.full_name}</p>
                      <StatusBadge {...CONTRACT_STATUS[c.status]} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      <span className="font-mono text-foreground">{formatContractNumber(c.number)}</span>
                      {c.current && <> v{c.current.version}</>} · <span className="font-mono">{formatPlate(c.vehicle.plate)}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">{lastEvent(c)}</p>
                  </div>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-hidden rounded-xl bg-card shadow-card ring-1 ring-foreground/10 md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Contrato</th>
                  <th className="px-4 py-3 font-medium">Motorista</th>
                  <th className="px-4 py-3 font-medium">Veículo</th>
                  <th className="px-4 py-3 font-medium">Última etapa</th>
                  <th className="px-4 py-3 font-medium">Situação</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b border-border/60 last:border-0 hover:bg-secondary/60">
                    <td className="px-4 py-3 font-mono font-semibold">
                      <Link href={`/locacoes/${c.rental_id}?aba=contrato`} className="hover:text-signal">
                        {formatContractNumber(c.number)}{c.current && <span className="font-normal text-muted-foreground"> v{c.current.version}</span>}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{c.driver.full_name}</td>
                    <td className="px-4 py-3">{c.vehicle.brand} {c.vehicle.model} · <span className="font-mono">{formatPlate(c.vehicle.plate)}</span></td>
                    <td className="px-4 py-3 text-muted-foreground">{lastEvent(c)}</td>
                    <td className="px-4 py-3"><StatusBadge {...CONTRACT_STATUS[c.status]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={CONTRACTS_PAGE_SIZE} total={total} basePath="/contratos" params={{ q, situacao: raw }} />
        </>
      )}
    </>
  )
}
