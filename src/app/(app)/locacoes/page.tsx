import type { Metadata } from 'next'
import Link from 'next/link'
import { KeyRound, Plus } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { RentalList } from '@/components/rentals/rental-list'
import { firstParam } from '@/lib/search'
import { getAlertDays } from '@/modules/drivers/queries'
import { listRentals, PAGE_SIZE, RENTAL_FILTERS } from '@/modules/rentals/queries'

export const metadata: Metadata = { title: 'Locações' }

export default async function RentalsPage({ searchParams }: PageProps<'/locacoes'>) {
  await requirePermission('rentals.manage')
  const sp = await searchParams
  const q = firstParam(sp.q)
  const filter = firstParam(sp.situacao)
  const page = parsePage(sp.pagina)
  const alertDays = await getAlertDays()
  const { rentals, total } = await listRentals({ q, filter, page, alertDays })
  const filtered = Boolean(q || filter)
  const newButton = <Button asChild><Link href="/locacoes/nova"><Plus /> Nova locação</Link></Button>

  return (
    <>
      <PageHeader
        title="Locações"
        description={`${total} ${total === 1 ? 'locação' : 'locações'}${filtered ? (total === 1 ? ' encontrada' : ' encontradas') : ''}`}
        actions={newButton}
      />
      <ListToolbar placeholder="Buscar por motorista, placa ou número" filters={[...RENTAL_FILTERS]} />
      {rentals.length === 0 ? (
        <EmptyState
          icon={KeyRound}
          title={filtered ? 'Nenhuma locação encontrada' : 'Nenhuma locação cadastrada'}
          description={filtered ? 'Ajuste a busca ou os filtros.' : 'Cadastre a primeira locação ligando um motorista a um veículo disponível.'}
          action={!filtered && newButton}
        />
      ) : (
        <>
          <RentalList rentals={rentals} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/locacoes" params={{ q, situacao: filter }} />
        </>
      )}
    </>
  )
}
