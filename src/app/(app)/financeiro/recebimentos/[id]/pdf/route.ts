import { z } from 'zod'
import { requirePermission } from '@/lib/auth/session'
import { documentMeta } from '@/modules/reports/meta'
import { getReceipt } from '@/modules/finance/receipt'
import { renderReceiptPdf } from '@/modules/finance/receipt-pdf'

export async function GET(_request: Request, { params }: RouteContext<'/financeiro/recebimentos/[id]/pdf'>) {
  const profile = await requirePermission('finance.view')
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return new Response('Recibo não encontrado.', { status: 404 })
  const receipt = await getReceipt(id)
  if (!receipt) return new Response('Recibo não encontrado.', { status: 404 })
  const meta = await documentMeta(profile.full_name)
  const body = await renderReceiptPdf(receipt, meta.generatedAt)
  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="recibo-${receipt.number}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
