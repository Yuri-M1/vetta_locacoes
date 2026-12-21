import type { Metadata } from 'next'
import { Receipt } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { ReceivableList } from '@/components/finance/receivable-list'
import { firstParam } from '@/lib/search'
import { listReceivables, PAGE_SIZE, RECEIVABLE_FILTERS } from '@/modules/finance/queries'

export const metadata: Metadata = { title: 'Contas a receber' }

export default async function ReceivablesPage({ searchParams }: PageProps<'/financeiro/receber'>) {
  await requirePermission('finance.view')
  const sp = await searchParams
  const q = firstParam(sp.q)
  const filter = firstParam(sp.situacao)
  const page = parsePage(sp.pagina)
  const { items, total, today } = await listReceivables({ q, filter, page })
  const filtered = Boolean(q || filter)

  return (
    <>
      <PageHeader eyebrow="Financeiro" title="Contas a receber"
        description={`${total} ${total === 1 ? 'parcela' : 'parcelas'}${filtered ? (total === 1 ? ' encontrada' : ' encontradas') : ''}`} />
      <ListToolbar placeholder="Buscar por motorista, placa ou locação" filters={[...RECEIVABLE_FILTERS]} />
      {items.length === 0 ? (
        <EmptyState icon={Receipt} title={filtered ? 'Nenhuma parcela encontrada' : 'Nenhuma parcela gerada'}
          description={filtered ? 'Ajuste a busca ou os filtros.' : 'As parcelas são geradas na ativação das locações.'} />
      ) : (
        <>
          <p className="mb-3 text-xs text-muted-foreground">Toque em uma parcela para registrar o pagamento.</p>
          <ReceivableList items={items} today={today} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/financeiro/receber" params={{ q, situacao: filter }} />
        </>
      )}
    </>
  )
}
