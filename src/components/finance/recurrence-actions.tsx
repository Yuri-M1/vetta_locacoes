'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Pencil, StopCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ActionDialog, DialogField as Field } from '@/components/common/action-dialog'
import { endRecurrenceAction } from '@/modules/finance/actions'

/** Editar e encerrar uma despesa recorrente. */
export function RecurrenceActions({ id, active, today, minEnd }: { id: string; active: boolean; today: string; minEnd: string }) {
  const [open, setOpen] = useState(false)
  if (!active) return null
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" asChild><Link href={`/financeiro/despesas/recorrentes/${id}/editar`}><Pencil /> Editar</Link></Button>
      <Button variant="outline" className="text-negative" onClick={() => setOpen(true)}><StopCircle /> Encerrar</Button>
      {open && (
        <ActionDialog destructive title="Encerrar despesa recorrente" submitLabel="Encerrar" onClose={() => setOpen(false)}
          description="Não haverá lançamentos depois da data de término. Os lançamentos posteriores ainda a pagar são cancelados; os pagos continuam no histórico."
          action={(fd) => endRecurrenceAction(id, { end_date: fd.get('end_date') ?? '' })}>
          <Field name="end_date" label="Último dia da despesa" required>
            <Input id="end_date" name="end_date" type="date" defaultValue={today < minEnd ? minEnd : today} min={minEnd} required />
          </Field>
        </ActionDialog>
      )}
    </div>
  )
}
