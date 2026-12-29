'use client'

import { useState, useTransition } from 'react'
import { ExternalLink, QrCode, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { CopyPixButton } from '@/modules/messages/copy-pix-button'
import { generateReceivablePixAction } from './actions'
import type { ReceivablePix } from './queries'

const ASAAS_URL = /^https:\/\/([a-z0-9-]+\.)*asaas\.com\//

/** Pix do Asaas da parcela: gera (ou atualiza) a cobrança e mostra o copia e cola para enviar ao motorista. */
export function ReceivablePixPanel({ receivableId, initial }: { receivableId: string; initial: ReceivablePix | null }) {
  const [pix, setPix] = useState(initial)
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function generate() {
    startTransition(async () => {
      const r = await generateReceivablePixAction(receivableId)
      if (!r.ok || !r.data) {
        const message = r.ok ? 'Não foi possível gerar o Pix no Asaas.' : r.error
        setError(message)
        toast.error(message)
        return
      }
      setError(undefined)
      setPix(r.data)
      toast.success(r.message)
    })
  }

  return (
    <div className="grid gap-3" data-testid="receivable-asaas-pix">
      {pix ? (
        <>
          <p className="text-sm">
            Cobrança de <strong className="font-mono">{formatBRL(pix.value)}</strong> com vencimento em {formatDate(pix.dueDate)}.
          </p>
          <p className="break-all rounded-lg bg-secondary p-3 font-mono text-xs" aria-label="Pix copia e cola">{pix.payload}</p>
          <CopyPixButton code={pix.payload} copiedHint="Cole o código na conversa com o motorista." />
          {pix.invoiceUrl && ASAAS_URL.test(pix.invoiceUrl) && (
            <a href={pix.invoiceUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-signal hover:underline">
              <ExternalLink className="size-4" aria-hidden /> Ver a cobrança no Asaas (QR Code)
            </a>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Gere um Pix só desta parcela no Asaas da locadora para enviar ao motorista. Quando ele pagar, o recebimento é lançado aqui automaticamente.
        </p>
      )}
      {error && <p role="alert" className="text-sm text-negative">{error}</p>}
      <Button type="button" variant={pix ? 'outline' : 'default'} onClick={generate} disabled={pending} className="w-full sm:w-fit">
        {pix ? <RefreshCw aria-hidden className={pending ? 'animate-spin' : undefined} /> : <QrCode aria-hidden />}
        {pending ? 'Gerando…' : pix ? 'Atualizar Pix do Asaas' : 'Gerar Pix do Asaas'}
      </Button>
      {pix && (
        <p className="text-xs text-muted-foreground">
          Atualizar recalcula o valor para hoje (multa e juros, se a parcela venceu) e mantém a mesma cobrança no Asaas.
        </p>
      )}
    </div>
  )
}
