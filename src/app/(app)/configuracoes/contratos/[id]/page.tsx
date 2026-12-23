import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Eye } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getTemplate } from '@/modules/contracts/queries'
import { CONTRACT_KINDS, templateHeading } from '@/modules/contracts/template'
import { TemplateEditor } from '@/modules/contracts/template-editor'
import { DraftControls } from '@/modules/contracts/template-controls'

export const metadata: Metadata = { title: 'Modelo de contrato' }

export default async function TemplatePage({ params }: PageProps<'/configuracoes/contratos/[id]'>) {
  await requirePermission('contracts.templates')
  const { id } = await params
  const t = await getTemplate(id)
  if (!t) notFound()
  const preview = (
    <Button asChild variant="outline">
      <a href={`/configuracoes/contratos/${t.id}/previa`} target="_blank" rel="noopener"><Eye /> Prévia em PDF</a>
    </Button>
  )

  if (!t.published_at) {
    return (
      <>
        <PageHeader eyebrow={`${CONTRACT_KINDS[t.kind].label} · rascunho`} title={`Versão ${t.version}`}
          description="Edite, salve e confira a prévia. A publicação torna esta versão o modelo dos próximos contratos."
          actions={<>{preview}<DraftControls id={t.id} version={t.version} /></>} />
        <TemplateEditor id={t.id} layout={t.layout} initial={{ name: t.name, notes: t.notes, clauses: t.clauses }} />
      </>
    )
  }

  return (
    <>
      <PageHeader eyebrow={`${CONTRACT_KINDS[t.kind].label} · ${t.is_current ? 'em uso' : 'histórico'}`} title={`Versão ${t.version} · ${t.name}`}
        description={t.legal_reviewed ? 'Publicado como revisado por advogado.' : 'Publicado com revisão jurídica pendente.'} actions={preview} />
      {t.notes && <p className="mb-4 rounded-lg bg-secondary p-3 text-sm text-muted-foreground">{t.notes}</p>}
      <div className="grid gap-3">
        {t.clauses.map((c, i) => (
          <Card key={i}><CardContent className="grid gap-2">
            <h2 className="text-sm font-semibold text-signal">{templateHeading(t.layout, i, c.title)}</h2>
            <p className="text-sm whitespace-pre-line">{c.text}</p>
          </CardContent></Card>
        ))}
      </div>
    </>
  )
}
