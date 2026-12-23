'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { CopyPlus, Loader2, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ActionDialog } from '@/components/common/action-dialog'
import { deleteTemplateDraftAction, newTemplateDraftAction, publishTemplateAction, setRequireSignedContractAction } from './actions'

/** Cria um rascunho a partir de um modelo publicado e abre o editor. */
export function NewDraftButton({ fromId, fromVersion }: { fromId: string; fromVersion: number }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => startTransition(async () => {
      const r = await newTemplateDraftAction(fromId)
      if (!r.ok) return void toast.error(r.error)
      toast.success(r.message)
      router.push(`/configuracoes/contratos/${r.data!.id}`)
    })}>
      {pending ? <Loader2 className="animate-spin" /> : <CopyPlus />} Nova versão a partir da v{fromVersion}
    </Button>
  )
}

/** Publicar (com declaração de revisão jurídica) e excluir um rascunho. */
export function DraftControls({ id, version }: { id: string; version: number }) {
  const router = useRouter()
  const [open, setOpen] = useState<'publish' | 'delete' | null>(null)
  return (
    <>
      <Button onClick={() => setOpen('publish')}><Upload /> Publicar versão {version}</Button>
      <Button variant="ghost" className="text-negative" onClick={() => setOpen('delete')}><Trash2 /> Excluir rascunho</Button>
      {open === 'publish' && (
        <ActionDialog title={`Publicar modelo v${version}`} submitLabel="Publicar" onClose={() => setOpen(null)}
          description="Salve as alterações antes de publicar. Depois de publicada, a versão não pode mais ser editada; os próximos contratos usarão este modelo. Contratos já gerados não mudam."
          action={async (fd) => {
            const r = await publishTemplateAction(id, fd.get('legal') === 'on')
            if (r.ok) router.push('/configuracoes/contratos')
            return r
          }}>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="legal" className="mt-1 size-4 accent-[var(--signal)]" />
            <span>Este texto foi revisado por advogado e está aprovado para uso comercial.</span>
          </label>
          <p className="text-xs text-muted-foreground">
            Sem esta marcação, os PDFs saem com o aviso &quot;Minuta-modelo pendente de revisão jurídica&quot; no rodapé.
          </p>
        </ActionDialog>
      )}
      {open === 'delete' && (
        <ActionDialog title="Excluir rascunho" submitLabel="Excluir" destructive onClose={() => setOpen(null)}
          description="O rascunho será excluído. Os modelos publicados não são afetados."
          action={async () => {
            const r = await deleteTemplateDraftAction(id)
            if (r.ok) router.push('/configuracoes/contratos')
            return r
          }}>
          {null}
        </ActionDialog>
      )}
    </>
  )
}

export function RequireSignedSwitch({ value }: { value: boolean }) {
  const [pending, startTransition] = useTransition()
  return (
    <Switch
      id="require-signed"
      checked={value}
      disabled={pending}
      onCheckedChange={(checked) => startTransition(async () => {
        const r = await setRequireSignedContractAction(checked)
        if (r.ok) toast.success(r.message)
        else toast.error(r.error)
      })}
    />
  )
}
