import Link from 'next/link'
import { ChevronRight, Download, FileSignature } from 'lucide-react'
import { EmptyState } from '@/components/common/empty-state'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate } from '@/lib/br/date'
import { formatPlate } from '@/lib/br/vehicle'
import { CONTRACT_STATUS } from '@/lib/labels'
import { formatContractNumber } from '@/modules/contracts/template'
import type { getDriverContracts } from '@/modules/contracts/queries'

/** Contratos do motorista (versão atual de cada locação), com acesso rápido ao PDF assinado. */
export function DriverContracts({ items }: { items: Awaited<ReturnType<typeof getDriverContracts>> }) {
  if (!items.length) {
    return <EmptyState icon={FileSignature} title="Nenhum contrato" description="Os contratos aparecem aqui quando uma locação do motorista é cadastrada." />
  }
  return (
    <ul className="grid gap-2">
      {items.map((c) => {
        const signed = c.current?.documents.find((d) => d.kind === 'assinado')
        return (
          <li key={c.id} className="flex items-center gap-2 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
            <Link href={`/locacoes/${c.rental_id}?aba=contrato`} className="flex min-w-0 flex-1 items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-mono font-semibold">{formatContractNumber(c.number)}{c.current && <span className="font-normal text-muted-foreground"> v{c.current.version}</span>}</p>
                  <StatusBadge {...CONTRACT_STATUS[c.status]} />
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {c.vehicle ? <>{c.vehicle.brand} {c.vehicle.model} · <span className="font-mono">{formatPlate(c.vehicle.plate)}</span></> : null}
                  {c.current?.signed_on ? ` · assinado em ${formatDate(c.current.signed_on)}` : c.current ? ` · gerado em ${formatDate(c.current.generated_at)}` : ''}
                </p>
              </div>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
            {signed && (
              <a href={`/contratos/documentos/${signed.id}?download=1`} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-medium hover:bg-accent" aria-label={`Baixar contrato assinado ${formatContractNumber(c.number)}`}>
                <Download className="size-4" /> <span className="hidden sm:inline">Assinado</span>
              </a>
            )}
          </li>
        )
      })}
    </ul>
  )
}
