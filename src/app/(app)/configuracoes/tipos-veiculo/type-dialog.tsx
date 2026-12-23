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
import { VEHICLE_BASE_KINDS } from '@/lib/labels'
import { vehicleTypeSchema, type VehicleTypeData, type VehicleTypeInput } from '@/schemas/vehicle-types'
import { saveVehicleTypeAction } from '@/modules/vehicle-types/actions'
import type { VehicleType } from '@/modules/vehicle-types/types'

const EMPTY: VehicleTypeInput = { name: '', description: '', base_kind: 'carro', sort_order: '', active: true }

function toForm(t: VehicleType): VehicleTypeInput {
  return { name: t.name, description: t.description ?? '', base_kind: t.base_kind, sort_order: String(t.sort_order), active: t.active }
}

export function VehicleTypeDialog({ type }: { type?: VehicleType }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const defaults = type ? toForm(type) : EMPTY
  const form = useForm<VehicleTypeInput, unknown, VehicleTypeData>({ resolver: zodResolver(vehicleTypeSchema), defaultValues: defaults })
  const errors = form.formState.errors

  const onSubmit = form.handleSubmit(() =>
    startTransition(async () => {
      const result = await saveVehicleTypeAction(type?.id ?? null, form.getValues())
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      if (!type) form.reset(EMPTY)
      setOpen(false)
    }),
  )

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) form.reset(defaults) }}>
      <DialogTrigger asChild>
        {type
          ? <Button variant="ghost" size="icon" aria-label={`Editar ${type.name}`}><Pencil /></Button>
          : <Button><Plus /> Novo tipo</Button>}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{type ? 'Editar tipo de veículo' : 'Novo tipo de veículo'}</DialogTitle>
          <DialogDescription>O tipo aparece no cadastro de veículos e nas simulações de locação.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <FormField id="type_name" label="Nome" required error={errors.name?.message} hint="Ex.: Moto elétrica, Caminhão leve, Veículo executivo.">
            <Input autoComplete="off" {...form.register('name')} />
          </FormField>
          <FormField id="type_base_kind" label="Categoria base" required error={errors.base_kind?.message}
            hint="Define o ícone e a tabela FIPE consultada nas simulações (carros, motos ou caminhões).">
            <NativeSelect {...form.register('base_kind')}>
              {Object.entries(VEHICLE_BASE_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </NativeSelect>
          </FormField>
          <FormField id="type_sort_order" label="Ordem na lista" error={errors.sort_order?.message} hint="Menor aparece primeiro. O primeiro tipo ativo é o padrão.">
            <Input inputMode="numeric" placeholder="100" {...form.register('sort_order')} />
          </FormField>
          <FormField id="type_description" label="Descrição" error={errors.description?.message}>
            <Textarea rows={2} {...form.register('description')} />
          </FormField>
          <SubmitButton pending={pending} size="lg" className="w-full">{type ? 'Salvar' : 'Criar tipo'}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  )
}
