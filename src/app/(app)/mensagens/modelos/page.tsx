import type { Metadata } from 'next'
import Link from 'next/link'
import { FileText, Plus } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { StatusBadge } from '@/components/common/status-badge'
import { Button } from '@/components/ui/button'
import { getMetaTemplateStates, listMessageTemplates } from '@/modules/messages/queries'

export const metadata: Metadata = { title: 'Modelos de mensagem' }

export default async function MessageTemplatesPage() {
  await requirePermission('messages.templates')
  const templates = await listMessageTemplates()
  const states = await getMetaTemplateStates(templates)
  return (
    <>
      <PageHeader eyebrow="Mensagens" title="Modelos"
        description="Modelos de mensagem do WhatsApp. Ao salvar um modelo novo, o sistema o envia para aprovação da Meta; só modelos aprovados podem iniciar conversa com o motorista."
        actions={<Button asChild><Link href="/mensagens/modelos/novo"><Plus /> Novo modelo</Link></Button>} />
      {templates.length === 0 ? (
        <EmptyState icon={FileText} title="Nenhum modelo cadastrado"
          description="Cadastre o texto do modelo (categoria Utilidade, Português (BR)). O sistema envia para aprovação da Meta, que costuma responder em minutos ou poucas horas." />
      ) : (
        <ul className="grid gap-2">
          {templates.map((t) => {
            const st = t.active ? states?.get(t.id) : undefined
            return (
              <li key={t.id}>
                <Link href={`/mensagens/modelos/${t.id}`} className="block rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 hover:bg-secondary/50">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{t.label}</p>
                    {!t.active && <StatusBadge label="Desativado" tone="neutral" />}
                    {st && <StatusBadge label={st.label} tone={st.tone} />}
                    <StatusBadge label={t.category === 'marketing' ? 'Marketing' : 'Utilidade'} tone="info" />
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">{t.meta_name} · {t.language}</p>
                  <p className="mt-2 line-clamp-3 text-sm whitespace-pre-wrap text-muted-foreground">{t.body}</p>
                  {st?.detail && <p className="mt-2 text-xs text-negative">{st.detail}</p>}
                  {st && st.label === 'Não existe na Meta' && (
                    <p className="mt-2 text-xs text-negative">Abra o modelo e salve para enviá-lo à aprovação da Meta.</p>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
