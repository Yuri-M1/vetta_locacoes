'use client'

import { useState, useTransition } from 'react'
import { ClipboardCheck, Loader2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/forms/native-select'
import { Label } from '@/components/ui/label'
import { ActionDialog, DialogField } from '@/components/common/action-dialog'
import { cancelInspectionAction, createInspectionAction } from '@/modules/inspections/actions'
import type { InspectionKind } from '@/modules/inspections/config'

/** Inicia a vistoria de entrega/devolução de uma locação e abre a tela de registro. */
export function StartInspectionButton({ rentalId, kind, variant = 'default', className }: {
  rentalId: string
  kind: InspectionKind
  variant?: 'default' | 'outline'
  className?: string
}) {
  const [pending, startTransition] = useTransition()
  return (
    <Button type="button" variant={variant} className={className} disabled={pending}
      onClick={() => startTransition(async () => {
        const r = await createInspectionAction(rentalId, kind)
        if (r && !r.ok) toast.error(r.error)
      })}>
      {pending ? <Loader2 className="animate-spin" /> : <ClipboardCheck />}
      {kind === 'entrega' ? 'Vistoria de entrega' : 'Vistoria de devolução'}
    </Button>
  )
}

/** Cancelamento com motivo (rascunho: equipe; concluída: admin/gerente — o banco confere). */
export function CancelInspectionButton({ id, finished }: { id: string; finished: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}><XCircle /> Cancelar vistoria</Button>
      {open && (
        <ActionDialog title="Cancelar vistoria" submitLabel="Cancelar vistoria" destructive onClose={() => setOpen(false)}
          description={finished
            ? 'A vistoria e as fotos ficam guardadas no histórico como canceladas. Depois disso, uma nova vistoria do mesmo tipo pode ser feita.'
            : 'O rascunho fica no histórico como cancelado.'}
          action={(fd) => cancelInspectionAction(id, { reason: fd.get('reason') ?? '' })}>
          <DialogField name="reason" label="Motivo" required>
            <Textarea id="reason" name="reason" rows={3} maxLength={300} required />
          </DialogField>
        </ActionDialog>
      )}
    </>
  )
}

type RentalOption = { id: string; label: string; kinds: InspectionKind[] }

/** Escolha da locação e do tipo para iniciar uma vistoria. */
export function NewInspectionForm({ rentals, initialRental }: { rentals: RentalOption[]; initialRental?: string }) {
  const [rentalId, setRentalId] = useState(initialRental && rentals.some((r) => r.id === initialRental) ? initialRental : '')
  const selected = rentals.find((r) => r.id === rentalId)
  const [kind, setKind] = useState<InspectionKind | ''>('')
  const kinds = selected?.kinds ?? []
  const effectiveKind = kind && kinds.includes(kind) ? kind : kinds.length === 1 ? kinds[0] : ''
  const [pending, startTransition] = useTransition()

  return (
    <form className="grid gap-4 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10"
      onSubmit={(e) => {
        e.preventDefault()
        if (!selected || !effectiveKind) return
        startTransition(async () => {
          const r = await createInspectionAction(selected.id, effectiveKind)
          if (r && !r.ok) toast.error(r.error)
        })
      }}>
      <div className="grid gap-1.5">
        <Label htmlFor="locacao">Locação</Label>
        <NativeSelect id="locacao" value={rentalId} onChange={(e) => { setRentalId(e.target.value); setKind('') }} required>
          <option value="">Selecione a locação</option>
          {rentals.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </NativeSelect>
      </div>
      <fieldset className="grid gap-1.5" disabled={!selected}>
        <legend className="mb-1.5 text-sm font-medium">Tipo de vistoria</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['entrega', 'devolucao'] as const).map((k) => {
            const allowed = kinds.includes(k)
            return (
              <button key={k} type="button" disabled={!allowed} aria-pressed={effectiveKind === k} onClick={() => setKind(k)}
                className="min-h-11 rounded-lg px-3 text-sm ring-1 ring-input transition-colors aria-pressed:bg-signal aria-pressed:font-semibold aria-pressed:text-background aria-pressed:ring-signal disabled:opacity-40">
                {k === 'entrega' ? 'Entrega' : 'Devolução'}
              </button>
            )
          })}
        </div>
        {selected && kinds.length === 0 && <p className="text-xs text-muted-foreground">Esta locação já tem as vistorias possíveis nesta etapa.</p>}
      </fieldset>
      <Button type="submit" disabled={pending || !selected || !effectiveKind}>
        {pending ? <Loader2 className="animate-spin" /> : <ClipboardCheck />} Iniciar vistoria
      </Button>
    </form>
  )
}
