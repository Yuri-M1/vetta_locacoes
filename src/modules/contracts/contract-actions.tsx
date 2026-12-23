'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Ban, FilePlus2, FileSignature, Loader2, MessageCircle, Send, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ActionDialog, DialogField as Field } from '@/components/common/action-dialog'
import { NativeSelect } from '@/components/forms/native-select'
import { createClient } from '@/lib/supabase/client'
import { DELIVERY_MEANS } from '@/schemas/contracts'
import {
  cancelContractAction, generateContractAction, registerManualDeliveryAction, registerSignedContractAction, sendContractWhatsappAction,
} from './actions'
import { hasDigitalSignature, isPdf } from './pdf-inspect'
import { CONTRACT_KINDS, CONTRACT_KIND_KEYS, type ContractKind } from './template'

const KIND_HINTS: Record<ContractKind, string> = {
  locacao: 'Locação simples: o veículo é devolvido ao fim do prazo.',
  locacao_compra: 'Aluguel com compra: ao fim do prazo (ex.: 48 meses) o veículo passa a ser do motorista.',
}

const MAX_PDF = 20 * 1024 * 1024
const VALIDATOR = 'https://validar.iti.gov.br'

export type ContractActionsProps = {
  rentalId: string
  versionId: string | null
  status: string | null
  canGenerate: boolean
  generateLabel: string
  /** Modelo de contrato atual da locação (sugerido ao gerar). */
  contractKind: ContractKind
  canCancel: boolean
  whatsapp: { configured: boolean; reason: string | null }
  /** Link wa.me com a mensagem pronta (envio manual pelo celular da empresa). */
  manualLink: string | null
  today: string
  generatedOn: string | null
}

/** Botões da aba Contrato: gerar, enviar (WhatsApp ou manual), registrar assinado e cancelar. */
export function ContractActions(p: ContractActionsProps) {
  const router = useRouter()
  const [open, setOpen] = useState<'generate' | 'manual' | 'signed' | 'cancel' | null>(null)
  const [pending, startTransition] = useTransition()
  const pendingSignature = p.status === 'gerado' || p.status === 'enviado_whatsapp' || p.status === 'aguardando_assinatura'

  function run(action: () => Promise<{ ok: boolean; message?: string; error?: string }>) {
    startTransition(async () => {
      const r = await action()
      if (r.ok) {
        toast.success(r.message)
        router.refresh()
      } else toast.error(r.error)
    })
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {p.versionId && pendingSignature && (
          <Button
            onClick={() => run(() => sendContractWhatsappAction(p.versionId!))}
            disabled={pending || !p.whatsapp.configured}
            aria-describedby={!p.whatsapp.configured ? 'whatsapp-off' : undefined}
          >
            {pending ? <Loader2 className="animate-spin" /> : <Send />} Enviar contrato pelo WhatsApp
          </Button>
        )}
        {p.versionId && pendingSignature && (
          <Button variant="outline" onClick={() => setOpen('manual')}><MessageCircle /> Registrar entrega manual</Button>
        )}
        {p.versionId && pendingSignature && (
          <Button variant="outline" onClick={() => setOpen('signed')}><FileSignature /> Registrar contrato assinado</Button>
        )}
        {p.canGenerate && (
          <Button variant={p.versionId ? 'outline' : 'default'} onClick={() => setOpen('generate')} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <FilePlus2 />} {p.generateLabel}
          </Button>
        )}
        {p.versionId && p.canCancel && (pendingSignature || p.status === 'assinado') && (
          <Button variant="ghost" className="text-negative" onClick={() => setOpen('cancel')}><Ban /> Cancelar contrato</Button>
        )}
      </div>
      {p.versionId && pendingSignature && !p.whatsapp.configured && (
        <p id="whatsapp-off" className="text-xs text-muted-foreground">
          Envio automático indisponível: {p.whatsapp.reason} Nada é enviado sem a integração; use a entrega manual.
        </p>
      )}

      {open === 'generate' && (
        <ActionDialog title={p.generateLabel} submitLabel="Gerar contrato" onClose={() => setOpen(null)}
          description="Escolha o modelo. O PDF sai com os dados atuais da locação, do motorista e do veículo; o termo de vistoria não acompanha o contrato (é emitido na entrega)."
          action={(fd) => generateContractAction(p.rentalId, fd.get('kind'))}>
          <fieldset className="grid gap-2">
            <legend className="sr-only">Modelo de contrato</legend>
            {CONTRACT_KIND_KEYS.map((k) => (
              <label key={k} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 has-[:checked]:border-signal has-[:checked]:bg-signal/5">
                <input type="radio" name="kind" value={k} defaultChecked={k === p.contractKind} className="mt-1 size-4 accent-[var(--signal)]" />
                <span className="grid gap-0.5">
                  <span className="text-sm font-medium">{CONTRACT_KINDS[k].label}</span>
                  <span className="text-xs text-muted-foreground">{KIND_HINTS[k]}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </ActionDialog>
      )}

      {open === 'manual' && p.versionId && (
        <ActionDialog title="Registrar entrega manual" submitLabel="Registrar entrega" onClose={() => setOpen(null)}
          description="Registre como o contrato chegou ao motorista. A situação passa a Aguardando assinatura — enviar não é assinar."
          action={(fd) => registerManualDeliveryAction(p.versionId!, { mean: fd.get('mean') ?? '', detail: fd.get('detail') ?? '' })}>
          {p.manualLink && (
            <div className="grid gap-2 rounded-lg bg-secondary p-3 text-sm">
              <p>Para enviar pelo celular da empresa: baixe o PDF original, abra a conversa e anexe o arquivo.</p>
              <a href={p.manualLink} target="_blank" rel="noopener noreferrer" className="font-medium text-signal underline underline-offset-4">
                Abrir conversa com mensagem pronta
              </a>
            </div>
          )}
          <Field name="mean" label="Meio de entrega" required>
            <NativeSelect id="mean" name="mean" defaultValue="whatsapp_manual" required>
              {Object.entries(DELIVERY_MEANS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </NativeSelect>
          </Field>
          <Field name="detail" label="Detalhe (opcional)" hint="Ex.: número ou e-mail usado, quem entregou.">
            <Input id="detail" name="detail" maxLength={80} />
          </Field>
        </ActionDialog>
      )}

      {open === 'signed' && p.versionId && (
        <SignedDialog rentalId={p.rentalId} versionId={p.versionId} today={p.today} minDate={p.generatedOn} onClose={() => setOpen(null)} />
      )}

      {open === 'cancel' && p.versionId && (
        <ActionDialog title="Cancelar contrato" submitLabel="Cancelar contrato" destructive onClose={() => setOpen(null)}
          description={p.status === 'assinado'
            ? 'O contrato assinado fica guardado no histórico. Depois do cancelamento, uma nova versão pode ser gerada.'
            : 'A versão atual fica no histórico como cancelada.'}
          action={(fd) => cancelContractAction(p.versionId!, { reason: fd.get('reason') ?? '' })}>
          <Field name="reason" label="Motivo" required>
            <Textarea id="reason" name="reason" rows={3} maxLength={500} required />
          </Field>
        </ActionDialog>
      )}
    </div>
  )
}

/** Upload do PDF assinado: confere no navegador, envia direto ao bucket privado e registra no servidor. */
function SignedDialog({ rentalId, versionId, today, minDate, onClose }: {
  rentalId: string; versionId: string; today: string; minDate: string | null; onClose: () => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [detected, setDetected] = useState<boolean | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)

  async function pick(f: File | null) {
    setFile(null)
    setDetected(null)
    setFileError(null)
    if (!f) return
    if (f.size > MAX_PDF) return setFileError('O PDF deve ter até 20 MB.')
    const bytes = new Uint8Array(await f.arrayBuffer())
    if (!isPdf(bytes)) return setFileError('Selecione um arquivo PDF.')
    setFile(f)
    setDetected(hasDigitalSignature(bytes))
  }

  return (
    <ActionDialog title="Registrar contrato assinado" submitLabel="Registrar assinado" onClose={onClose}
      description="Envie o PDF assinado devolvido pelo motorista. O original e o assinado ficam guardados com hash SHA-256."
      action={async (fd) => {
        if (!file) return { ok: false, error: fileError ?? 'Selecione o PDF assinado.' }
        if (fd.get('confirmed') !== 'on') return { ok: false, error: 'Confirme que conferiu a assinatura no validador oficial.' }
        if (!detected && fd.get('allowUnsigned') !== 'on') {
          return { ok: false, error: 'Nenhuma assinatura digital encontrada. Marque a opção de contrato assinado à mão, se for o caso.' }
        }
        const path = `${rentalId}/${versionId}/assinado-${crypto.randomUUID()}.pdf`
        const { error } = await createClient().storage.from('contracts').upload(path, file, { contentType: 'application/pdf', upsert: false })
        if (error) return { ok: false, error: 'Não foi possível enviar o arquivo. Verifique a conexão e tente novamente.' }
        return registerSignedContractAction({
          versionId, path, fileName: file.name, signedOn: fd.get('signedOn') ?? '', confirmed: fd.get('confirmed') === 'on',
          allowUnsigned: fd.get('allowUnsigned') === 'on',
        })
      }}>
      <Field name="file" label="PDF assinado" required>
        <Input id="file" name="file" type="file" accept="application/pdf,.pdf" required onChange={(e) => pick(e.target.files?.[0] ?? null)} />
      </Field>
      {fileError && <p role="alert" className="text-sm text-negative">{fileError}</p>}
      {detected === true && (
        <p className="flex items-center gap-2 rounded-lg bg-positive/10 p-3 text-sm text-positive">
          <ShieldCheck className="size-4 shrink-0" /> Assinatura digital encontrada no arquivo.
        </p>
      )}
      {detected === false && (
        <div className="grid gap-2 rounded-lg bg-warning/10 p-3 text-sm">
          <p className="font-medium text-warning">Nenhuma assinatura digital foi encontrada neste PDF.</p>
          <label className="flex items-start gap-2">
            <input type="checkbox" name="allowUnsigned" className="mt-1 size-4 accent-[var(--signal)]" />
            <span>O contrato foi assinado à mão e digitalizado (sem assinatura digital).</span>
          </label>
        </div>
      )}
      <Field name="signedOn" label="Data da assinatura" required>
        <Input id="signedOn" name="signedOn" type="date" defaultValue={today} min={minDate ?? undefined} max={today} required />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirmed" className="mt-1 size-4 accent-[var(--signal)]" />
        <span>
          Conferi a assinatura do motorista no validador oficial{' '}
          <a href={VALIDATOR} target="_blank" rel="noopener noreferrer" className="text-signal underline underline-offset-4">validar.iti.gov.br</a>{' '}
          (ou, se assinado à mão, conferi o documento físico).
        </span>
      </label>
    </ActionDialog>
  )
}
