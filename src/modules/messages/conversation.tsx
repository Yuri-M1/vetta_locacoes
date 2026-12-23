'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Check, CheckCheck, Clock, Loader2, Send, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDateTime } from '@/lib/br/date'
import { MESSAGE_STATUS } from '@/lib/labels'
import { cn } from '@/lib/utils'
import { sendTextMessageAction } from './actions'
import { OptOutSwitch, RetryMessageButton } from './message-controls'
import type { ConversationMessage } from './queries'

function StatusIcon({ status }: { status: ConversationMessage['status'] }) {
  if (status === 'lida') return <CheckCheck className="size-3.5 text-info" aria-hidden />
  if (status === 'entregue') return <CheckCheck className="size-3.5" aria-hidden />
  if (status === 'enviada') return <Check className="size-3.5" aria-hidden />
  if (status === 'falhou') return <TriangleAlert className="size-3.5 text-negative" aria-hidden />
  return <Clock className="size-3.5" aria-hidden />
}

/** Conversa de WhatsApp com o motorista: histórico, texto livre (janela de 24 h) e preferência de recebimento. */
export function DriverConversation({ driverId, messages, windowOpen, optOutAt, phone, blocked, configured, canSend }: {
  driverId: string
  messages: ConversationMessage[]
  windowOpen: boolean
  optOutAt: string | null
  phone: string | null
  blocked: boolean
  configured: boolean
  canSend: boolean
}) {
  const router = useRouter()
  const [text, setText] = useState('')
  const [pending, startTransition] = useTransition()
  const canWrite = configured && canSend && windowOpen && !optOutAt && !blocked && Boolean(phone)

  function send(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      const r = await sendTextMessageAction(driverId, { body: text })
      if (!r.ok) return void toast.error(r.error)
      toast.success(r.message)
      setText('')
      router.refresh()
    })
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
        <OptOutSwitch driverId={driverId} optedOut={Boolean(optOutAt)} />
        {canSend && !optOutAt && !blocked && (
          <Button asChild variant="outline" size="sm">
            <Link href={`/mensagens?motorista=${driverId}`}><Send /> Enviar modelo</Link>
          </Button>
        )}
      </div>
      {optOutAt && <p className="text-xs text-muted-foreground">Pediu para não receber mensagens em {formatDateTime(optOutAt)}. Disparos não são enviados.</p>}
      {!configured && <p className="text-xs text-warning">A integração com o WhatsApp não está configurada: nenhuma mensagem é enviada ou recebida.</p>}

      <ol className="grid max-h-[32rem] gap-2 overflow-y-auto rounded-xl bg-secondary/40 p-3" aria-label="Mensagens">
        {messages.map((m) => {
          const inbound = m.direction === 'entrada'
          const at = inbound ? m.received_at : m.sent_at ?? m.scheduled_for ?? m.created_at
          return (
            <li key={m.id} className={cn('flex', inbound ? 'justify-start' : 'justify-end')}>
              <div className={cn('max-w-[85%] rounded-xl px-3 py-2 text-sm shadow-xs', inbound ? 'rounded-tl-none bg-card' : 'rounded-tr-none bg-signal/15')}>
                {m.dispatch?.title && <p className="mb-1 text-[0.7rem] font-semibold text-signal">{m.dispatch.title}</p>}
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className="mt-1 flex items-center justify-end gap-1 text-[0.7rem] text-muted-foreground">
                  {formatDateTime(at)}
                  {!inbound && <><StatusIcon status={m.status} /><span className="sr-only">{MESSAGE_STATUS[m.status].label}</span></>}
                </p>
                {m.status === 'pendente' && <StatusBadge label={MESSAGE_STATUS.pendente.label} tone="info" className="mt-1" />}
                {m.status === 'falhou' && (
                  <div className="mt-1 grid gap-1">
                    {m.error && <p className="text-xs text-negative">{m.error}</p>}
                    {canSend && <RetryMessageButton id={m.id} disabled={!configured} />}
                  </div>
                )}
              </div>
            </li>
          )
        })}
        {!messages.length && <li className="py-8 text-center text-sm text-muted-foreground">Nenhuma mensagem com este motorista.</li>}
      </ol>

      {canSend && (
        <form onSubmit={send} className="grid gap-2">
          <Textarea aria-label="Responder ao motorista" value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4096}
            disabled={!canWrite || pending}
            placeholder={canWrite ? 'Escreva a resposta…' : 'Texto livre só nas 24 horas seguintes à última mensagem do motorista.'} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {windowOpen
                ? 'Janela de 24 horas aberta: pode responder com texto livre.'
                : 'Fora da janela de 24 horas, o WhatsApp só permite iniciar a conversa com um modelo aprovado.'}
            </p>
            <Button type="submit" disabled={!canWrite || pending || !text.trim()}>
              {pending ? <Loader2 className="animate-spin" /> : <Send />} Enviar
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
