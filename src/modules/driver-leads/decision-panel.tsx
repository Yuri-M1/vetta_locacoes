'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Check, Mail, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { SubmitButton } from '@/components/forms/submit-button'
import type { Database } from '@/types/database'
import { decideDriverLeadAction, resendDecisionEmailAction } from './actions'

type Status = Database['public']['Enums']['driver_lead_status']

export function LeadDecisionPanel({ leadId, status, canResend }: { leadId: string; status: Status; canResend: boolean }) {
  const router = useRouter()
  const [mode, setMode] = useState<'aprovar' | 'reprovar' | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const decided = status === 'aprovado' || status === 'reprovado'

  function open(next: 'aprovar' | 'reprovar') {
    setMode(next)
    setNote('')
    setError(null)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const approve = mode === 'aprovar'
    if (!approve && note.trim().length < 5) {
      setError('Explique ao motorista o motivo (ex.: quais documentos reenviar).')
      return
    }
    startTransition(async () => {
      const result = await decideDriverLeadAction(leadId, { approve, note })
      if (!result.ok) {
        setError(result.fieldErrors?.note?.[0] ?? result.error)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      setMode(null)
      router.refresh()
    })
  }

  function resend() {
    startTransition(async () => {
      const result = await resendDecisionEmailAction(leadId)
      if (result.ok) toast.success(result.message)
      else toast.error(result.error)
      router.refresh()
    })
  }

  if (mode) {
    return (
      <form onSubmit={submit} className="grid gap-3" data-testid="lead-decision-form">
        <label htmlFor="decision-note" className="text-sm font-medium">
          {mode === 'aprovar' ? 'Recado ao motorista (opcional)' : 'Motivo da reprovação (vai no e-mail ao motorista)'}
        </label>
        <Textarea id="decision-note" rows={4} value={note} maxLength={1000} autoFocus
          placeholder={mode === 'aprovar' ? 'Ex.: vamos te chamar no WhatsApp para agendar a retirada.' : 'Ex.: a foto da CNH está ilegível. Envie uma nova foto da frente e do verso.'}
          aria-invalid={Boolean(error) || undefined}
          onChange={(e) => { setNote(e.target.value); setError(null) }} />
        {error && <p role="alert" className="text-xs text-negative">{error}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => setMode(null)}>Cancelar</Button>
          <SubmitButton pending={pending} pendingLabel="Salvando…" variant={mode === 'aprovar' ? 'default' : 'destructive'}>
            {mode === 'aprovar' ? 'Confirmar aprovação' : 'Confirmar reprovação'}
          </SubmitButton>
        </div>
        <p className="text-xs text-muted-foreground">O motorista recebe o resultado por e-mail. A resposta dele chega no e-mail da locadora.</p>
      </form>
    )
  }

  return (
    <div className="grid gap-2">
      {decided && <p className="text-xs text-muted-foreground">Mudou de ideia? Você pode alterar a decisão; o motorista recebe um novo e-mail.</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" disabled={pending || status === 'aprovado'} onClick={() => open('aprovar')}><Check /> Aprovar</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => open('reprovar')}><X /> Reprovar</Button>
      </div>
      {canResend && (
        <Button type="button" variant="ghost" disabled={pending} onClick={resend}><Mail /> Reenviar e-mail ao motorista</Button>
      )}
    </div>
  )
}
