import Link from 'next/link'
import { KeyRound, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/common/empty-state'
import { RentalList } from '@/components/rentals/rental-list'
import type { RentalListItem } from '@/modules/rentals/queries'

/** Aba "Locações" dos detalhes de motorista e veículo. */
export function RentalsTab({ rentals, newHref, canCreate, hide, emptyText }: {
  rentals: RentalListItem[]
  newHref: string
  canCreate: boolean
  hide: 'driver' | 'vehicle'
  emptyText: string
}) {
  const action = canCreate
    ? <Button asChild variant="outline"><Link href={newHref}><Plus /> Nova locação</Link></Button>
    : null
  if (rentals.length === 0) {
    return <EmptyState icon={KeyRound} title="Nenhuma locação" description={emptyText} action={action} />
  }
  return (
    <div className="grid gap-3">
      {action && <div className="flex justify-end">{action}</div>}
      <RentalList rentals={rentals} hide={hide} />
    </div>
  )
}
