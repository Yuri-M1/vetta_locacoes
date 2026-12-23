import type { Metadata } from 'next'
import Link from 'next/link'
import { Car, ChevronRight, Plus } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/common/empty-state'
import { ExpiryBadge } from '@/components/common/expiry-badge'
import { ListToolbar } from '@/components/common/list-toolbar'
import { Pagination, parsePage } from '@/components/common/pagination'
import { StatusBadge } from '@/components/common/status-badge'
import { formatPlate } from '@/lib/br/vehicle'
import { VEHICLE_STATUS } from '@/lib/labels'
import { firstParam } from '@/lib/search'
import { listVehicles, PAGE_SIZE, VEHICLE_FILTERS } from '@/modules/vehicles/queries'
import { vehicleTypeOptions } from '@/modules/vehicle-types/queries'
import { VehicleTypeIcon } from '@/components/common/vehicle-type-icon'

export const metadata: Metadata = { title: 'Veículos' }

const km = new Intl.NumberFormat('pt-BR')

export default async function VehiclesPage({ searchParams }: PageProps<'/veiculos'>) {
  await requirePermission('vehicles.manage')
  const sp = await searchParams
  const q = firstParam(sp.q)
  const filter = firstParam(sp.situacao)
  const type = firstParam(sp.tipo)
  const page = parsePage(sp.pagina)
  const [{ vehicles, total, today, alertDays }, types] = await Promise.all([listVehicles({ q, filter, type, page }), vehicleTypeOptions()])
  const filtered = Boolean(q || filter || type)

  const docBadges = (v: (typeof vehicles)[number]) => (
    <>
      <ExpiryBadge label="Licenciamento" date={v.licensing_due_date} today={today} alertDays={alertDays} />
      <ExpiryBadge label="IPVA" date={v.ipva_due_date} today={today} alertDays={alertDays} />
      <ExpiryBadge label="Seguro" date={v.insurance_due_date} today={today} alertDays={alertDays} />
    </>
  )

  return (
    <>
      <PageHeader
        title="Veículos"
        description={`${total} ${total === 1 ? 'veículo' : 'veículos'}${filtered ? (total === 1 ? ' encontrado' : ' encontrados') : ' na frota'}`}
        actions={<Button asChild><Link href="/veiculos/novo"><Plus /> Novo veículo</Link></Button>}
      />
      <ListToolbar placeholder="Buscar por placa, marca ou modelo" filters={[...VEHICLE_FILTERS]} />
      {types.length > 1 && (
        <div className="-mt-1">
          <ListToolbar placeholder="Tipo de veículo" filterParam="tipo" searchable={false} allLabel="Todos os tipos" filters={types.map((t) => ({ value: t.id, label: t.name }))} />
        </div>
      )}

      {vehicles.length === 0 ? (
        <EmptyState
          icon={Car}
          title={filtered ? 'Nenhum veículo encontrado' : 'Nenhum veículo cadastrado'}
          description={filtered ? 'Ajuste a busca ou os filtros.' : 'Cadastre o primeiro veículo da frota.'}
          action={!filtered && <Button asChild><Link href="/veiculos/novo"><Plus /> Novo veículo</Link></Button>}
        />
      ) : (
        <>
          <ul className="grid gap-2 md:hidden">
            {vehicles.map((v) => (
              <li key={v.id}>
                <Link href={`/veiculos/${v.id}`} className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 active:bg-secondary">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary" title={v.vehicle_types?.name}>
                    <VehicleTypeIcon kind={v.vehicle_types?.base_kind} className="size-5 text-signal" aria-label={v.vehicle_types?.name ?? 'Veículo'} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate font-semibold">{v.brand} {v.model}</p>
                      <StatusBadge {...VEHICLE_STATUS[v.status]} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      <span className="font-mono text-foreground">{formatPlate(v.plate)}</span> · {v.model_year} · {v.color} · {km.format(v.odometer_km)} km
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">{docBadges(v)}</div>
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
                  <th className="px-4 py-3 font-medium">Placa</th>
                  <th className="px-4 py-3 font-medium">Veículo</th>
                  <th className="px-4 py-3 font-medium">Tipo</th>
                  <th className="px-4 py-3 text-right font-medium">Km</th>
                  <th className="px-4 py-3 font-medium">Documentação</th>
                  <th className="px-4 py-3 font-medium">Situação</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v) => (
                  <tr key={v.id} className="border-b border-border/60 last:border-0 hover:bg-secondary/60">
                    <td className="px-4 py-3 font-mono font-semibold">
                      <Link href={`/veiculos/${v.id}`} className="hover:text-signal">{formatPlate(v.plate)}</Link>
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/veiculos/${v.id}`} className="font-semibold hover:text-signal">{v.brand} {v.model}</Link>
                      <p className="text-xs text-muted-foreground">{[v.version, v.model_year, v.color].filter(Boolean).join(' · ')}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="inline-flex items-center gap-1.5"><VehicleTypeIcon kind={v.vehicle_types?.base_kind} className="size-4 text-muted-foreground" aria-hidden />{v.vehicle_types?.name}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{km.format(v.odometer_km)}</td>
                    <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{docBadges(v)}</div></td>
                    <td className="px-4 py-3"><StatusBadge {...VEHICLE_STATUS[v.status]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/veiculos" params={{ q, situacao: filter, tipo: type }} />
        </>
      )}
    </>
  )
}
