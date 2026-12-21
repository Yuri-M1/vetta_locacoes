'use client'

import { useCallback } from 'react'
import type { FieldValues, Path, PathValue, UseFormReturn } from 'react-hook-form'
import { lookupCep } from '@/lib/br/cep'

type AddressFields<T> = { street: Path<T>; district: Path<T>; city: Path<T>; state: Path<T>; number: Path<T> }

/** Preenche o endereço a partir do CEP (ViaCEP). Campos continuam editáveis. */
export function useCepAutofill<T extends FieldValues>(form: UseFormReturn<T, unknown, unknown>, fields: AddressFields<T>) {
  return useCallback(
    async (cep: string) => {
      if (cep.replace(/\D/g, '').length !== 8) return
      const address = await lookupCep(cep)
      if (!address) return
      const opts = { shouldDirty: true, shouldValidate: true }
      const set = (name: Path<T>, value: string) => value && form.setValue(name, value as PathValue<T, Path<T>>, opts)
      set(fields.street, address.street)
      set(fields.district, address.district)
      set(fields.city, address.city)
      set(fields.state, address.state)
      form.setFocus(fields.number)
    },
    [form, fields],
  )
}
