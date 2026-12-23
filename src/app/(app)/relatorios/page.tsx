import type { Metadata } from 'next'
import Link from 'next/link'
import { FileSpreadsheet, FileText } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { ReportFilters } from '@/components/reports/report-filters'
import { todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { EXPENSE_CATEGORIES } from '@/lib/labels'
import { buildReport } from '@/modules/reports/datasets'
import { formatCell } from '@/modules/reports/format'
import { parseReportFilters, reportQueryString } from '@/modules/reports/types'

export const metadata: Metadata = { title: 'Relatórios' }

export default async function ReportsPage({ searchParams }: PageProps<'/relatorios'>) {
  await requirePermission('reports.view')
  const raw = await searchParams
  const sp = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]))
  const filters = parseReportFilters(sp, todayISO())
  const supabase = await createClient()
  const [ds, vehicles, drivers, categories] = await Promise.all([
    buildReport(filters),
    supabase.from('vehicles').select('id, plate, brand, model').is('deleted_at', null).order('plate'),
    supabase.from('drivers').select('id, full_name').is('deleted_at', null).order('full_name'),
    supabase.from('maintenance_categories').select('id, name').order('name'),
  ])
  const qs = reportQueryString(filters)

  return (
    <>
      <PageHeader eyebrow="Gestão" title="Relatórios" description="Valores calculados no banco de dados. Exporte para Excel ou PDF com os mesmos filtros." />
      <ReportFilters
        initial={{
          relatorio: filters.type, periodo: filters.period.preset, de: filters.period.from, ate: filters.period.to,
          veiculo: filters.vehicleId ?? '', motorista: filters.driverId ?? '', locacao: filters.rentalNumber ? String(filters.rentalNumber) : '',
          categoria: filters.category ?? '', situacao: filters.situation ?? '',
        }}
        vehicles={(vehicles.data ?? []).map((v) => ({ value: v.id, label: `${formatPlate(v.plate)} · ${v.brand} ${v.model}` }))}
        drivers={(drivers.data ?? []).map((d) => ({ value: d.id, label: d.full_name }))}
        categories={{
          maintenance: (categories.data ?? []).map((c) => ({ value: `m:${c.id}`, label: c.name })),
          expense: Object.entries(EXPENSE_CATEGORIES).map(([k, l]) => ({ value: `e:${k}`, label: l })),
        }}
      />

      <section className="mt-5">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{ds.title}</h2>
            <ul className="text-xs text-muted-foreground">{ds.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
          <div className="flex gap-2">
            <a href={`/relatorios/exportar?${qs}&formato=xlsx`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ring-1 ring-border hover:bg-secondary">
              <FileSpreadsheet className="size-4 text-positive" aria-hidden /> Excel
            </a>
            <a href={`/relatorios/exportar?${qs}&formato=pdf`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium ring-1 ring-border hover:bg-secondary">
              <FileText className="size-4 text-negative" aria-hidden /> PDF
            </a>
          </div>
        </div>

        {ds.rows.length === 0 ? (
          <p className="rounded-xl bg-card p-6 text-center text-sm text-muted-foreground shadow-card ring-1 ring-foreground/10">Nenhum registro para os filtros escolhidos.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl bg-card shadow-card ring-1 ring-foreground/10">
            <table className="w-full min-w-max text-sm">
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr>
                  {ds.columns.map((c) => (
                    <th key={c.key} className={`px-3 py-2.5 font-medium ${c.type === 'money' || c.type === 'int' || c.type === 'percent' ? 'text-right' : ''}`}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ds.rows.map((row, i) => {
                  const href = typeof row._href === 'string' ? row._href : null
                  return (
                    <tr key={String(row._id ?? i)} className="border-b border-border/60 last:border-0 hover:bg-secondary/40">
                      {ds.columns.map((c, j) => {
                        const text = formatCell(c, row[c.key])
                        const right = c.type === 'money' || c.type === 'int' || c.type === 'percent'
                        return (
                          <td key={c.key} className={`px-3 py-2 ${right ? 'text-right font-mono' : ''} ${c.type === 'date' ? 'font-mono' : ''}`}>
                            {j === 0 && href ? <Link href={href} className="text-signal hover:underline">{text || '—'}</Link> : text}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
              {ds.totals && (
                <tfoot className="border-t-2 border-border font-semibold">
                  <tr>
                    {ds.columns.map((c, j) => (
                      <td key={c.key} className={`px-3 py-2.5 ${c.key in ds.totals! ? 'text-right font-mono' : ''}`}>
                        {j === 0 ? 'Total' : c.key in ds.totals! ? formatBRL(ds.totals![c.key]) : ''}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
        {ds.truncated && <p className="mt-2 text-xs text-warning">Mostrando as primeiras linhas. Refine os filtros para ver tudo.</p>}
      </section>
    </>
  )
}
