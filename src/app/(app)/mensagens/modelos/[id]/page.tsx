import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { MessageTemplateForm } from '@/modules/messages/template-form'
import { getMessageTemplate } from '@/modules/messages/queries'

export const metadata: Metadata = { title: 'Modelo de mensagem' }

export default async function EditMessageTemplatePage({ params }: PageProps<'/mensagens/modelos/[id]'>) {
  await requirePermission('messages.templates')
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const t = await getMessageTemplate(id)
  if (!t) notFound()
  return (
    <>
      <PageHeader eyebrow="Mensagens · Modelos" title={t.label} />
      <MessageTemplateForm id={t.id} initial={t} />
    </>
  )
}
