import type { NextRequest } from 'next/server'
import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { todayISO } from '@/lib/br/date'
import { buildReport } from '@/modules/reports/datasets'
import { documentMeta } from '@/modules/reports/meta'
import { renderPdf } from '@/modules/reports/render-pdf'
import { renderXlsx } from '@/modules/reports/render-xlsx'
import { parseReportFilters } from '@/modules/reports/types'

export async function GET(request: NextRequest) {
  const profile = await requirePermission('reports.view')
  const sp = Object.fromEntries(request.nextUrl.searchParams.entries())
  const format = sp.formato === 'pdf' ? 'pdf' : sp.formato === 'xlsx' ? 'xlsx' : null
  if (!format) return new Response('Formato inválido.', { status: 400 })

  const filters = parseReportFilters(sp, todayISO())
  const dataset = await buildReport(filters)
  const meta = await documentMeta(profile.full_name)
  const body = format === 'pdf' ? await renderPdf(dataset, meta) : await renderXlsx(dataset, meta)

  // Exportações contêm dados pessoais (nomes de motoristas): ficam registradas na auditoria.
  const supabase = await createClient()
  await supabase.rpc('log_event', {
    p_action: 'report.exported',
    p_table_name: 'reports',
    p_record_id: filters.type,
    p_context: { format, from: filters.period.from, to: filters.period.to, rows: dataset.rows.length },
  })

  const name = `rodatrampo-${filters.type}-${filters.period.from}-a-${filters.period.to}.${format}`
  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
