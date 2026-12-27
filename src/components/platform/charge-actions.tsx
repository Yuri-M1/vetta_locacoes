'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { Loader2, Receipt, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cancelTenantChargesAction, issueTenantChargeAction } from '@/modules/platform/actions'

/** Gerar a fatura agora ou cancelar a que está em aberto (Asaas). */
export function ChargeActions({ tenantId, hasOpen, canIssue }: { tenantId: string; hasOpen: boolean; canIssue: boolean }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function run(action: () => Promise<{ ok: boolean; message?: string; error?: string }>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return
    startTransition(async () => {
      const r = await action()
      if (r.ok) toast.success(r.message)
      else toast.error(r.error)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-wrap gap-2">
      {!hasOpen && canIssue && (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => issueTenantChargeAction(tenantId))}>
          {pending ? <Loader2 className="animate-spin" /> : <Receipt />} Gerar fatura agora
        </Button>
      )}
      {hasOpen && (
        <Button size="sm" variant="outline" className="text-negative" disabled={pending}
          onClick={() => run(() => cancelTenantChargesAction(tenantId), 'Cancelar a fatura em aberto? Ela será excluída no Asaas.')}>
          {pending ? <Loader2 className="animate-spin" /> : <XCircle />} Cancelar fatura em aberto
        </Button>
      )}
    </div>
  )
}
