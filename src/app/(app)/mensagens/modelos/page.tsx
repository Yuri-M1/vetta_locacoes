import type { Metadata } from 'next'
import Link from 'next/link'
import { FileText, Plus } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { StatusBadge } from '@/components/common/status-badge'
import { Button } from '@/components/ui/button'
import { listMessageTemplates } from '@/modules/messages/queries'

export const metadata: Metadata = { title: 'Modelos de mensagem' }

export default async function MessageTemplatesPage() {
  await requirePermission('messages.templates')
  const templates = await listMessageTemplates()
  return (
    <>
      <PageHeader eyebrow="Mensagens" title="Modelos"
        description="Cópia dos modelos aprovados no WhatsApp Manager. Só modelos aprovados podem iniciar conversa com o motorista."
        actions={<Button asChild><Link href="/mensagens/modelos/novo"><Plus /> Novo modelo</Link></Button>} />
      {templates.length === 0 ? (
        <EmptyState icon={FileText} title="Nenhum modelo cadastrado"
          description="Crie o modelo no WhatsApp Manager (categoria Utilidade, idioma Português (BR)), aguarde a aprovação e cadastre-o aqui com o mesmo nome e texto." />
      ) : (
        <ul className="grid gap-2">
          {templates.map((t) => (
            <li key={t.id}>
              <Link href={`/mensagens/modelos/${t.id}`} className="block rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{t.label}</p>
                  {!t.active && <StatusBadge label="Desativado" tone="neutral" />}
                  <StatusBadge label={t.category === 'marketing' ? 'Marketing' : 'Utilidade'} tone="info" />
                </div>
                <p className="mt-0.5 font-mono text-xs text-muted-foreground">{t.meta_name} · {t.language}</p>
                <p className="mt-2 line-clamp-3 text-sm whitespace-pre-wrap text-muted-foreground">{t.body}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
