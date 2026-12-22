import type { Metadata } from 'next'
import Link from 'next/link'
import { FileText } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { whatsappStatus } from '@/lib/integrations/whatsapp'
import { firstParam } from '@/lib/search'
import { isoToLocalDateTime } from '@/schemas/inspections'
import { PageHeader } from '@/components/layout/page-header'
import { EmptyState } from '@/components/common/empty-state'
import { Button } from '@/components/ui/button'
import { DispatchForm } from '@/modules/messages/dispatch-form'
import { getMetaTemplateStates, listDriverOptions, listMessageTemplates } from '@/modules/messages/queries'

export const metadata: Metadata = { title: 'Nova mensagem' }

/** Próxima hora cheia, no horário de Brasília (sugestão para o agendamento). */
function nextFullHour(now = new Date()): string {
  const next = new Date(now.getTime() + 60 * 60 * 1000)
  next.setUTCMinutes(0, 0, 0)
  return isoToLocalDateTime(next.toISOString())
}

export default async function NewMessagePage({ searchParams }: PageProps<'/mensagens'>) {
  const profile = await requirePermission('messages.send')
  const sp = await searchParams
  const preset = firstParam(sp.motorista)
  const [active, drivers] = await Promise.all([listMessageTemplates({ activeOnly: true }), listDriverOptions()])
  const states = await getMetaTemplateStates(active)
  const templates = active.map((t) => {
    const st = states?.get(t.id)
    return st && !st.usable ? { ...t, notice: st.label.toLowerCase() } : t
  })
  const canTemplates = can(profile.role, 'messages.templates')

  return (
    <>
      <PageHeader eyebrow="Mensagens" title="Nova mensagem"
        description="Envie agora ou programe mensagens de WhatsApp para os motoristas, uma vez ou com repetição." />
      {templates.length === 0 ? (
        <EmptyState icon={FileText} title="Nenhum modelo de mensagem disponível"
          description="Mensagens iniciadas pela empresa precisam de um modelo aprovado pela Meta. Cadastre aqui os modelos aprovados no WhatsApp Manager."
          action={canTemplates ? <Button asChild><Link href="/mensagens/modelos/novo">Cadastrar modelo</Link></Button> : undefined} />
      ) : (
        <DispatchForm
          templates={templates}
          drivers={drivers}
          canBroadcast={can(profile.role, 'messages.broadcast')}
          configured={whatsappStatus().configured}
          presetDriverId={preset && drivers.some((d) => d.id === preset) ? preset : undefined}
          defaultStart={nextFullHour()}
        />
      )}
    </>
  )
}
