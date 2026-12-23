/* eslint-disable @next/next/no-img-element -- URLs assinadas temporárias do Storage privado */
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AlertTriangle, CheckCircle2, FileText } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDateTime } from '@/lib/br/date'
import { formatPlate } from '@/lib/br/vehicle'
import { formatRentalNumber } from '@/lib/rentals'
import { firstParam } from '@/lib/search'
import {
  ACCESSORIES, CHECKLIST_ITEMS, CONDITIONS, PHOTO_KINDS, compareInspections, formatInspectionNumber, fuelLabel,
} from '@/modules/inspections/config'
import { getInspection } from '@/modules/inspections/queries'

export const metadata: Metadata = { title: 'Comparar vistorias' }

const km = new Intl.NumberFormat('pt-BR')

export default async function ComparePage({ searchParams }: PageProps<'/vistorias/comparar'>) {
  await requirePermission('rentals.manage')
  const sp = await searchParams
  const [d, r] = await Promise.all([getInspection(firstParam(sp.entrega) ?? ''), getInspection(firstParam(sp.devolucao) ?? '')])
  // Só compara entrega e devolução concluídas da mesma locação e do mesmo veículo.
  if (!d || !r || d.kind !== 'entrega' || r.kind !== 'devolucao' || d.rental_id !== r.rental_id || d.vehicle_id !== r.vehicle_id
      || d.status !== 'concluida' || r.status !== 'concluida') notFound()

  const c = compareInspections(d, r)
  const alerts = c.newDamages.length + c.missingAccessories.length

  const rows: { label: string; before: string; after: string; changed: boolean }[] = [
    { label: 'Data e hora', before: formatDateTime(d.performed_at), after: formatDateTime(r.performed_at), changed: false },
    { label: 'Quilometragem', before: `${km.format(d.odometer_km ?? 0)} km`, after: `${km.format(r.odometer_km ?? 0)} km`, changed: false },
    { label: 'Combustível', before: fuelLabel(d.fuel_level), after: fuelLabel(r.fuel_level), changed: (c.fuelDelta ?? 0) < 0 },
    { label: 'Condições gerais', before: d.general_condition ? CONDITIONS[d.general_condition] : '—', after: r.general_condition ? CONDITIONS[r.general_condition] : '—', changed: c.conditionChanged },
  ]

  return (
    <>
      <PageHeader
        eyebrow="Comparação de vistorias"
        title={`${d.vehicle.brand} ${d.vehicle.model} · ${formatPlate(d.vehicle.plate)}`}
        description={`${d.driver.full_name} · ${formatRentalNumber(d.rental.number)} · ${formatInspectionNumber(d.number)} × ${formatInspectionNumber(r.number)}`}
        actions={<Button asChild variant="outline"><a href={`/vistorias/${r.id}/pdf`} target="_blank" rel="noopener noreferrer"><FileText /> PDF da devolução (com comparação)</a></Button>}
      />

      <ul className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <li className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
          <p className="text-xs text-muted-foreground">Quilômetros rodados</p>
          <p className="font-mono text-xl font-semibold">{c.kmDriven == null ? '—' : `${km.format(c.kmDriven)} km`}</p>
        </li>
        <li className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
          <p className="text-xs text-muted-foreground">Combustível</p>
          <p className="font-mono text-xl font-semibold">{fuelLabel(d.fuel_level)} → {fuelLabel(r.fuel_level)}</p>
        </li>
        <li className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
          <p className="text-xs text-muted-foreground">Avarias novas</p>
          <p className={`font-mono text-xl font-semibold ${c.newDamages.length ? 'text-negative' : ''}`}>{c.newDamages.length}</p>
        </li>
        <li className="rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10">
          <p className="text-xs text-muted-foreground">Acessórios não devolvidos</p>
          <p className={`font-mono text-xl font-semibold ${c.missingAccessories.length ? 'text-negative' : ''}`}>{c.missingAccessories.length}</p>
        </li>
      </ul>

      <p className={`mb-5 flex items-center gap-2 text-sm ${alerts ? 'text-negative' : 'text-positive'}`}>
        {alerts ? <AlertTriangle className="size-4" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
        {alerts ? 'Há diferenças que podem gerar cobrança ao motorista. Confira as fotos abaixo.' : 'Nenhuma avaria nova e todos os acessórios devolvidos.'}
      </p>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card><CardContent>
          <h2 className="mb-3 text-base font-semibold">Registro</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1 font-medium">Item</th><th className="py-1 font-medium">Entrega</th><th className="py-1 font-medium">Devolução</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t border-border/60">
                  <th scope="row" className="py-1.5 pr-2 text-left font-normal text-muted-foreground">{row.label}</th>
                  <td className="py-1.5 pr-2">{row.before}</td>
                  <td className={`py-1.5 ${row.changed ? 'font-semibold text-negative' : ''}`}>{row.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent></Card>

        <Card><CardContent>
          <h2 className="mb-3 text-base font-semibold">Checklist e acessórios</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1 font-medium">Item</th><th className="py-1 font-medium">Entrega</th><th className="py-1 font-medium">Devolução</th></tr></thead>
            <tbody>
              {CHECKLIST_ITEMS.map((item) => {
                const a = d.checklist[item.key]?.status
                const b = r.checklist[item.key]?.status
                return (
                  <tr key={item.key} className="border-t border-border/60">
                    <th scope="row" className="py-1.5 pr-2 text-left font-normal text-muted-foreground">
                      {item.label}
                      {r.checklist[item.key]?.note && <span className="block text-xs">{r.checklist[item.key]?.note}</span>}
                    </th>
                    <td className="py-1.5 pr-2"><StatusBadge label={a === 'avaria' ? 'Avaria' : 'OK'} tone={a === 'avaria' ? 'negative' : 'positive'} /></td>
                    <td className="py-1.5"><StatusBadge label={b === 'avaria' ? (a === 'avaria' ? 'Avaria' : 'Avaria nova') : 'OK'} tone={b === 'avaria' ? 'negative' : 'positive'} /></td>
                  </tr>
                )
              })}
              {ACCESSORIES.filter((acc) => d.accessories.includes(acc.key) || r.accessories.includes(acc.key)).map((acc) => {
                const a = d.accessories.includes(acc.key)
                const b = r.accessories.includes(acc.key)
                return (
                  <tr key={acc.key} className="border-t border-border/60">
                    <th scope="row" className="py-1.5 pr-2 text-left font-normal text-muted-foreground">{acc.label}</th>
                    <td className="py-1.5 pr-2">{a ? 'Entregue' : '—'}</td>
                    <td className={`py-1.5 ${a && !b ? 'font-semibold text-negative' : ''}`}>{b ? 'Devolvido' : a ? 'Não devolvido' : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </CardContent></Card>
      </div>

      <section aria-labelledby="fotos-lado-a-lado">
        <h2 id="fotos-lado-a-lado" className="mb-3 text-base font-semibold">Fotos lado a lado</h2>
        <ul className="grid gap-4 lg:grid-cols-2">
          {PHOTO_KINDS.map((slot) => {
            const before = d.photos.filter((p) => p.kind === slot.kind)
            const after = r.photos.filter((p) => p.kind === slot.kind)
            if (!before.length && !after.length) return null
            return (
              <li key={slot.kind} className="rounded-xl bg-card p-3 shadow-card ring-1 ring-foreground/10">
                <h3 className="mb-2 text-sm font-semibold">{slot.label}</h3>
                <div className="grid grid-cols-2 gap-3">
                  {[['Entrega', before], ['Devolução', after]].map(([label, list]) => (
                    <div key={label as string} className="min-w-0">
                      <p className="mb-1 text-xs text-muted-foreground">{label as string}</p>
                      <div className="grid gap-2">
                        {(list as typeof before).length === 0 && <p className="text-xs text-muted-foreground">Sem foto.</p>}
                        {(list as typeof before).map((p) => (
                          <a key={p.id} href={p.url ?? '#'} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg ring-1 ring-foreground/10">
                            <img src={p.thumbUrl ?? p.url ?? ''} alt={`${slot.label} na ${(label as string).toLowerCase()}${p.caption ? `: ${p.caption}` : ''}`} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                            {p.caption && <span className="block truncate px-2 py-1 text-xs">{p.caption}</span>}
                          </a>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <p className="mt-5 text-sm">
        <Link href={`/vistorias/${d.id}`} className="text-signal hover:underline">Abrir vistoria de entrega</Link>
        <span className="text-muted-foreground" aria-hidden> · </span>
        <Link href={`/vistorias/${r.id}`} className="text-signal hover:underline">Abrir vistoria de devolução</Link>
      </p>
    </>
  )
}
