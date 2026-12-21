import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, ShieldCheck } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { StatusBadge } from '@/components/common/status-badge'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { RENTAL_STATUS } from '@/lib/labels'
import { formatRentalNumber } from '@/lib/rentals'
import { firstParam } from '@/lib/search'
import { DEPOSIT_FILTERS, listDeposits, PAGE_SIZE } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Cauções' }

export default async function DepositsPage({ searchParams }: PageProps<'/financeiro/caucoes'>) {
  await requirePermission('finance.view')
  const sp = await searchParams
  const filter = firstParam(sp.situacao)
  const page = parsePage(sp.pagina)
  const { items, total } = await listDeposits({ filter, page })

  return (
    <>
      <PageHeader eyebrow="Financeiro" title="Cauções" description="Garantias das locações. Não são receita: ficam separadas do resultado." />
      <ListToolbar placeholder="" filters={[...DEPOSIT_FILTERS]} searchable={false} />
      {items.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="Nenhuma caução encontrada" description="As cauções são definidas no cadastro da locação e movimentadas na aba Caução." />
      ) : (
        <>
          <ul className="grid gap-2">
            {items.map((d) => (
              <li key={d.rental_id}>
                <Link href={`/locacoes/${d.rental_id}?aba=caucao`} className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate font-semibold">{d.driver?.full_name ?? '—'}</p>
                      <StatusBadge {...RENTAL_STATUS[d.status]} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      <span className="font-mono">{formatRentalNumber(d.number)}</span>{d.vehicle ? <> · <span className="font-mono">{formatPlate(d.vehicle.plate)}</span></> : null}
                    </p>
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <div><dt className="text-muted-foreground">Contratada</dt><dd className="font-mono">{formatBRL(d.contracted)}</dd></div>
                      <div><dt className="text-muted-foreground">Em poder</dt><dd className="font-mono font-semibold">{formatBRL(d.balance)}</dd></div>
                      <div><dt className="text-muted-foreground">{d.status === 'cancelada' ? 'Recebida' : 'Falta receber'}</dt><dd className="font-mono">{formatBRL(d.status === 'cancelada' ? d.received : d.to_receive)}</dd></div>
                    </dl>
                  </div>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/financeiro/caucoes" params={{ situacao: filter }} />
        </>
      )}
    </>
  )
}
