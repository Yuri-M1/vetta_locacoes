import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, UserPlus } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { ListToolbar } from '@/components/common/list-toolbar'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDateTime } from '@/lib/br/date'
import { formatPhone } from '@/lib/br/phone'
import { DRIVER_LEAD_STATUS } from '@/lib/labels'
import { firstParam } from '@/lib/search'
import { LEAD_FILTERS, listDriverLeads } from '@/modules/driver-leads/queries'

export const metadata: Metadata = { title: 'Motoristas interessados' }

export default async function DriverLeadsPage({ searchParams }: PageProps<'/motoristas/interessados'>) {
  await requirePermission('drivers.leads')
  const status = firstParam((await searchParams).situacao)
  const leads = await listDriverLeads({ status })

  return (
    <>
      <PageHeader
        eyebrow="Motoristas"
        title="Interessados"
        description="Cadastros enviados pelo botão “Cadastre-se” dos anúncios. Analise os dados e documentos e aprove ou reprove."
      />
      <ListToolbar placeholder="" searchable={false} filters={[...LEAD_FILTERS]} />

      {leads.length === 0 ? (
        <EmptyState
          icon={UserPlus}
          title={status ? 'Nenhum cadastro nesta situação' : 'Nenhum motorista interessado ainda'}
          description="O link de cadastro de cada veículo fica na aba Anúncio do veículo. Use-o no botão “Cadastre-se” do anúncio pago."
        />
      ) : (
        <ul className="grid gap-2" data-testid="lead-list">
          {leads.map((l) => (
            <li key={l.id}>
              <Link href={`/motoristas/interessados/${l.id}`}
                className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/40 active:bg-secondary">
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate font-semibold">{l.full_name}</p>
                    <StatusBadge {...DRIVER_LEAD_STATUS[l.status]} />
                  </div>
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">{l.vehicle_label}</p>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                    {formatPhone(l.whatsapp)} · enviado em {formatDateTime(l.submitted_at)}
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
