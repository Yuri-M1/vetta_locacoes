import { requirePermission } from '@/lib/auth/session'
import { formatDateTime } from '@/lib/br/date'
import { getTemplate } from '@/modules/contracts/queries'
import { renderContractPdf } from '@/modules/contracts/pdf'
import { exampleValues, unknownPlaceholders } from '@/modules/contracts/template'

/** Prévia do modelo com dados de exemplo (marcada como sem valor contratual). Nada é gravado. */
export async function GET(_request: Request, { params }: RouteContext<'/configuracoes/contratos/[id]/previa'>) {
  await requirePermission('contracts.templates')
  const { id } = await params
  const t = await getTemplate(id)
  if (!t) return new Response('Modelo não encontrado.', { status: 404 })
  const unknown = unknownPlaceholders(t.clauses)
  if (unknown.length) {
    return new Response(`O modelo tem campos desconhecidos: ${unknown.map((k) => `{{${k}}}`).join(', ')}. Corrija e salve antes da prévia.`, {
      status: 422, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
  const pdf = await renderContractPdf({
    number: 'CTR-000000',
    version: 1,
    clauses: t.clauses,
    kind: t.kind,
    layout: t.layout,
    values: exampleValues(),
    legalReviewed: t.legal_reviewed,
    templateVersion: t.version,
    generatedAt: formatDateTime(new Date()),
    preview: true,
  })
  return new Response(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="previa-modelo-v${t.version}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
