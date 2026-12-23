import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { Badge } from '@/components/ui/badge'
import { VehicleTypeIcon } from '@/components/common/vehicle-type-icon'
import { VEHICLE_BASE_KINDS } from '@/lib/labels'
import { listVehicleTypes } from '@/modules/vehicle-types/queries'
import { VehicleTypeDialog } from './type-dialog'
import { ToggleVehicleType } from './toggle-active'

export const metadata: Metadata = { title: 'Tipos de veículo' }

export default async function VehicleTypesPage() {
  const profile = await requirePermission('vehicles.manage')
  const canEdit = can(profile.role, 'vehicles.types')
  const supabase = await createClient()
  const [types, { data: usage }] = await Promise.all([
    listVehicleTypes(),
    supabase.from('vehicles').select('vehicle_type_id').is('deleted_at', null).neq('status', 'vendido'),
  ])
  const counts = new Map<string, number>()
  for (const v of usage ?? []) counts.set(v.vehicle_type_id, (counts.get(v.vehicle_type_id) ?? 0) + 1)

  return (
    <>
      <PageHeader
        eyebrow="Configurações"
        title="Tipos de veículo"
        description={canEdit ? 'Classificação da frota usada no cadastro de veículos e nas simulações.' : 'Somente administradores e gerentes alteram os tipos de veículo.'}
        actions={canEdit && <VehicleTypeDialog />}
      />
      <ul className="grid gap-2 md:grid-cols-2">
        {types.map((t) => {
          const n = counts.get(t.id) ?? 0
          return (
            <li key={t.id} className="flex min-h-16 items-center gap-3 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
                <VehicleTypeIcon kind={t.base_kind} className={t.active ? 'size-5 text-signal' : 'size-5 text-muted-foreground'} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className={t.active ? 'font-semibold' : 'font-semibold text-muted-foreground line-through'}>{t.name}</p>
                <p className="text-xs text-muted-foreground">
                  {VEHICLE_BASE_KINDS[t.base_kind]} · {n} {n === 1 ? 'veículo' : 'veículos'}
                </p>
                {t.description && <p className="mt-0.5 text-xs text-muted-foreground">{t.description}</p>}
              </div>
              {!t.active && <Badge variant="outline">Inativo</Badge>}
              {canEdit && (
                <>
                  <VehicleTypeDialog type={t} />
                  <ToggleVehicleType id={t.id} name={t.name} active={t.active} />
                </>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
