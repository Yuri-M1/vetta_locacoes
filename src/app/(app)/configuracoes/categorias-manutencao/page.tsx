import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { Badge } from '@/components/ui/badge'
import { MAINTENANCE_KINDS } from '@/lib/labels'
import { CategoryDialog } from './category-dialog'
import { ToggleActive } from './toggle-active'

export const metadata: Metadata = { title: 'Categorias de manutenção' }

const km = new Intl.NumberFormat('pt-BR')

function interval(c: { interval_km: number | null; interval_months: number | null }) {
  const parts = [
    c.interval_km ? `${km.format(c.interval_km)} km` : null,
    c.interval_months ? `${c.interval_months} ${c.interval_months === 1 ? 'mês' : 'meses'}` : null,
  ].filter(Boolean)
  return parts.length ? `A cada ${parts.join(' ou ')}` : 'Sem intervalo definido'
}

export default async function MaintenanceCategoriesPage() {
  const profile = await requirePermission('maintenance.manage')
  const canEdit = can(profile.role, 'maintenance.categories')
  const supabase = await createClient()
  const { data: categories, error } = await supabase
    .from('maintenance_categories')
    .select('*')
    .order('active', { ascending: false })
    .order('name')
  if (error) throw error

  const groups = (Object.keys(MAINTENANCE_KINDS) as (keyof typeof MAINTENANCE_KINDS)[])
    .map((kind) => ({ kind, items: categories.filter((c) => c.kind === kind) }))
    .filter((g) => g.items.length > 0)

  return (
    <>
      <PageHeader
        eyebrow="Configurações"
        title="Categorias de manutenção"
        description={canEdit ? 'Tipos de serviço usados nas manutenções e nos alertas preventivos.' : 'Somente administradores e gerentes alteram as categorias.'}
        actions={canEdit && <CategoryDialog />}
      />
      <div className="grid gap-6">
        {groups.map(({ kind, items }) => (
          <section key={kind}>
            <h2 className="mb-2 font-mono text-[0.68rem] tracking-[0.25em] text-muted-foreground uppercase">{MAINTENANCE_KINDS[kind]}</h2>
            <ul className="grid gap-2 md:grid-cols-2">
              {items.map((c) => (
                <li key={c.id} className="flex min-h-16 items-center gap-3 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10" data-inactive={!c.active || undefined}>
                  <div className="min-w-0 flex-1">
                    <p className={c.active ? 'font-semibold' : 'font-semibold text-muted-foreground line-through'}>{c.name}</p>
                    <p className="text-xs text-muted-foreground">{interval(c)}</p>
                    {c.description && <p className="mt-0.5 text-xs text-muted-foreground">{c.description}</p>}
                  </div>
                  {!c.active && <Badge variant="outline">Inativa</Badge>}
                  {canEdit && (
                    <>
                      <CategoryDialog category={c} />
                      <ToggleActive id={c.id} name={c.name} active={c.active} />
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}
