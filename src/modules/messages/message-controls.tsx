'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Ban, Loader2, Pause, Play, RotateCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ActionDialog } from '@/components/common/action-dialog'
import { retryMessageAction, setDispatchStatusAction, setDriverOptOutAction } from './actions'

/** Pausar, retomar e cancelar um disparo programado. */
export function DispatchControls({ id, status }: { id: string; status: 'ativa' | 'pausada' | 'concluida' | 'cancelada' }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [confirm, setConfirm] = useState(false)
  if (status === 'concluida' || status === 'cancelada') return null

  const change = (next: 'ativa' | 'pausada') => startTransition(async () => {
    const r = await setDispatchStatusAction(id, next)
    if (!r.ok) return void toast.error(r.error)
    toast.success(r.message)
    router.refresh()
  })

  return (
    <div className="flex flex-wrap gap-1">
      {status === 'ativa' ? (
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => change('pausada')}>
          {pending ? <Loader2 className="animate-spin" /> : <Pause />} Pausar
        </Button>
      ) : (
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => change('ativa')}>
          {pending ? <Loader2 className="animate-spin" /> : <Play />} Retomar
        </Button>
      )}
      <Button variant="ghost" size="sm" className="text-negative" disabled={pending} onClick={() => setConfirm(true)}><Ban /> Cancelar</Button>
      {confirm && (
        <ActionDialog title="Cancelar disparo" submitLabel="Cancelar disparo" destructive onClose={() => setConfirm(false)}
          description="Os próximos envios deste disparo não acontecerão e as mensagens ainda programadas serão canceladas. Mensagens já enviadas não são afetadas."
          action={() => setDispatchStatusAction(id, 'cancelada')}>
          {null}
        </ActionDialog>
      )}
    </div>
  )
}

/** Cria uma nova tentativa a partir de uma mensagem que falhou. */
export function RetryMessageButton({ id, disabled }: { id: string; disabled?: boolean }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Button variant="ghost" size="sm" disabled={pending || disabled} onClick={() => startTransition(async () => {
      const r = await retryMessageAction(id)
      if (!r.ok) return void toast.error(r.error)
      toast.success(r.message)
      router.refresh()
    })}>
      {pending ? <Loader2 className="animate-spin" /> : <RotateCw />} Reenviar
    </Button>
  )
}

/** Registro do pedido do motorista para não receber mensagens (ou do novo consentimento). */
export function OptOutSwitch({ driverId, optedOut }: { driverId: string; optedOut: boolean }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <label htmlFor="wa-opt-in" className="flex items-center gap-3 text-sm">
      <Switch id="wa-opt-in" checked={!optedOut} disabled={pending} onCheckedChange={(receive) => startTransition(async () => {
        const r = await setDriverOptOutAction(driverId, !receive)
        if (!r.ok) return void toast.error(r.error)
        toast.success(r.message)
        router.refresh()
      })} />
      Aceita receber mensagens da empresa
    </label>
  )
}
