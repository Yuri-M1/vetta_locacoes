import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { MessageTemplateForm } from '@/modules/messages/template-form'

export const metadata: Metadata = { title: 'Novo modelo de mensagem' }

export default async function NewMessageTemplatePage() {
  await requirePermission('messages.templates')
  return (
    <>
      <PageHeader eyebrow="Mensagens · Modelos" title="Novo modelo"
        description="Cadastre um modelo já aprovado no WhatsApp Manager, com o mesmo nome, idioma e texto." />
      <MessageTemplateForm id={null} />
    </>
  )
}
