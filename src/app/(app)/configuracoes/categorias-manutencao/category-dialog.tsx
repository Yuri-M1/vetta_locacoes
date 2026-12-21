'use client'

import { useState, useTransition } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Pencil, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { FormField } from '@/components/forms/form-field'
import { NativeSelect } from '@/components/forms/native-select'
import { SubmitButton } from '@/components/forms/submit-button'
import { applyFieldErrors } from '@/lib/forms'
import { MAINTENANCE_KINDS } from '@/lib/labels'
import { maintenanceCategorySchema, type MaintenanceCategoryData, type MaintenanceCategoryInput } from '@/schemas/maintenance'
import { saveMaintenanceCategoryAction } from '@/modules/maintenance/actions'
import type { Database } from '@/types/database'

type Category = Database['public']['Tables']['maintenance_categories']['Row']

const EMPTY: MaintenanceCategoryInput = { name: '', description: '', kind: 'preventiva', interval_km: '', interval_months: '', active: true }

function toForm(c: Category): MaintenanceCategoryInput {
  return {
    name: c.name, description: c.description ?? '', kind: c.kind,
    interval_km: c.interval_km?.toString() ?? '', interval_months: c.interval_months?.toString() ?? '', active: c.active,
  }
}

export function CategoryDialog({ category }: { category?: Category }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const defaults = category ? toForm(category) : EMPTY
  const form = useForm<MaintenanceCategoryInput, unknown, MaintenanceCategoryData>({ resolver: zodResolver(maintenanceCategorySchema), defaultValues: defaults })
  const errors = form.formState.errors

  const onSubmit = form.handleSubmit(() =>
    startTransition(async () => {
      const result = await saveMaintenanceCategoryAction(category?.id ?? null, form.getValues())
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      if (!category) form.reset(EMPTY)
      setOpen(false)
    }),
  )

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) form.reset(defaults) }}>
      <DialogTrigger asChild>
        {category
          ? <Button variant="ghost" size="icon" aria-label={`Editar ${category.name}`}><Pencil /></Button>
          : <Button><Plus /> Nova categoria</Button>}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{category ? 'Editar categoria' : 'Nova categoria'}</DialogTitle>
          <DialogDescription>Os intervalos alimentam os alertas de manutenção preventiva.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <FormField id="cat_name" label="Nome" required error={errors.name?.message}>
            <Input autoComplete="off" {...form.register('name')} />
          </FormField>
          <FormField id="cat_kind" label="Tipo" required error={errors.kind?.message}>
            <NativeSelect {...form.register('kind')}>
              {Object.entries(MAINTENANCE_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </NativeSelect>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField id="cat_km" label="A cada (km)" error={errors.interval_km?.message}>
              <Input inputMode="numeric" placeholder="Ex.: 10000" {...form.register('interval_km')} />
            </FormField>
            <FormField id="cat_months" label="A cada (meses)" error={errors.interval_months?.message}>
              <Input inputMode="numeric" placeholder="Ex.: 6" {...form.register('interval_months')} />
            </FormField>
          </div>
          <FormField id="cat_description" label="Descrição" error={errors.description?.message}>
            <Textarea rows={2} {...form.register('description')} />
          </FormField>
          <SubmitButton pending={pending} size="lg" className="w-full">{category ? 'Salvar' : 'Criar categoria'}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  )
}
