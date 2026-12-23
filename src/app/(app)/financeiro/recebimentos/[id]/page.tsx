import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Download } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { Card, CardContent } from '@/components/ui/card'
import { MediaGallery } from '@/components/media/media-gallery'
import { PrintButton } from '@/components/common/print-button'
import { FINANCE_FILE_KINDS } from '@/lib/labels'
import { getReceipt } from '@/modules/finance/receipt'

export const metadata: Metadata = { title: 'Recibo' }

export default async function ReceiptPage({ params }: PageProps<'/financeiro/recebimentos/[id]'>) {
  const profile = await requirePermission('finance.view')
  const { id } = await params
  const r = await getReceipt(id)
  if (!r) notFound()
  const total = r.lines[r.lines.length - 1]

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/financeiro/parcelas/${r.payment.receivable.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Voltar para a parcela
        </Link>
        <div className="flex gap-2">
          <PrintButton />
          <a href={`/financeiro/recebimentos/${id}/pdf`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            <Download className="size-4" aria-hidden /> Baixar PDF
          </a>
        </div>
      </div>

      <Card className="mx-auto max-w-3xl print:shadow-none print:ring-0">
        <CardContent className="grid gap-6 p-6 sm:p-10">
          <header className="border-b-2 border-signal pb-4">
            <p className="text-lg font-semibold">{r.company.name}</p>
            <div className="text-xs text-muted-foreground">
              {r.company.tradeName && <p>{r.company.tradeName}</p>}
              {r.company.document && <p>{r.company.document}</p>}
              {r.company.address && <p>{r.company.address}</p>}
              {r.company.contact && <p>{r.company.contact}</p>}
            </div>
          </header>

          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-wide">RECIBO</h1>
              <p className="text-sm text-muted-foreground">Nº <span className="font-mono">{r.number}</span></p>
            </div>
            <p className="font-mono text-2xl font-bold">{total.value}</p>
          </div>

          {r.reversed && <p role="alert" className="rounded-lg bg-negative/10 p-3 text-sm font-semibold text-negative">{r.reversed}</p>}

          <p className="text-justify leading-relaxed">{r.body}</p>

          <dl className="grid gap-1 text-sm">
            {r.lines.map((l, i) => (
              <div key={l.label} className={`flex justify-between gap-4 py-1 ${i === r.lines.length - 1 ? 'border-t border-border pt-2 font-semibold' : 'text-muted-foreground'}`}>
                <dt>{l.label}</dt>
                <dd className="font-mono text-foreground">{l.value}</dd>
              </div>
            ))}
          </dl>

          <p>{r.place}</p>
          <div className="mx-auto mt-8 w-64 border-t border-foreground pt-2 text-center text-sm">
            <p className="font-semibold">{r.company.name}</p>
            {r.company.document && <p className="text-xs text-muted-foreground">{r.company.document}</p>}
          </div>
          <p className="text-xs text-muted-foreground">{r.registered}</p>
        </CardContent>
      </Card>

      <section className="mx-auto mt-6 max-w-3xl print:hidden">
        <h2 className="mb-2 text-base font-semibold">Comprovantes</h2>
        <p className="mb-3 text-sm text-muted-foreground">Comprovante do Pix, boleto ou transferência. Visível só para administração e gerência.</p>
        <MediaGallery target="payment_file" parentId={r.payment.id} kinds={FINANCE_FILE_KINDS} canDelete={can(profile.role, 'finance.manage')} />
      </section>
    </>
  )
}
