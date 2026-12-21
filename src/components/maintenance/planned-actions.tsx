'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Ban, CheckCircle2, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { ActionDialog, DialogField as Field } from '@/components/common/action-dialog'
import { cancelPlannedMaintenanceAction } from '@/modules/maintenance/records-actions'

/** Registrar realização, editar e cancelar uma manutenção prevista em aberto. */
export function PlannedActions({ plannedId, canCancel }: { plannedId: string; canCancel: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild><Link href={`/manutencao/nova?prevista=${plannedId}`}><CheckCircle2 /> Registrar realização</Link></Button>
      <Button variant="outline" asChild><Link href={`/manutencao/previstas/${plannedId}/editar`}><Pencil /> Editar</Link></Button>
      {canCancel && <Button variant="outline" className="text-negative" onClick={() => setOpen(true)}><Ban /> Cancelar</Button>}
      {open && (
        <ActionDialog destructive title="Cancelar manutenção prevista" submitLabel="Confirmar cancelamento" onClose={() => setOpen(false)}
          description="A previsão deixa de contar na previsão de despesas. O registro continua no histórico."
          action={(fd) => cancelPlannedMaintenanceAction(plannedId, { reason: fd.get('reason') ?? '' })}>
          <Field name="reason" label="Motivo do cancelamento" required><Textarea id="reason" name="reason" rows={2} maxLength={300} required /></Field>
        </ActionDialog>
      )}
    </div>
  )
}
