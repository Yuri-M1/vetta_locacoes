import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { whatsappStatus } from '@/lib/integrations/whatsapp'
import { MessagesNav } from '@/modules/messages/messages-nav'

export default async function MessagesLayout({ children }: LayoutProps<'/mensagens'>) {
  const profile = await requirePermission('messages.send')
  const wa = whatsappStatus()
  return (
    <>
      <MessagesNav showTemplates={can(profile.role, 'messages.templates')} showAutomation={can(profile.role, 'messages.broadcast')} />
      {!wa.configured && (
        <p role="status" className="mb-4 rounded-lg bg-warning/10 p-3 text-sm text-warning ring-1 ring-warning/30">
          A integração com o WhatsApp não está configurada. É possível cadastrar modelos e programar envios, mas nenhuma mensagem
          é enviada até a configuração{wa.missing.length ? ` (faltam: ${wa.missing.join(', ')})` : ''}.
        </p>
      )}
      {children}
    </>
  )
}
