'use client'

import * as React from 'react'
import { Input } from '@/components/ui/input'

type MaskedInputProps = React.ComponentProps<typeof Input> & { mask: (value: string) => string }

/** Input que aplica uma máscara durante a digitação (compatível com `register` do React Hook Form). */
export function MaskedInput({ mask, onChange, ...props }: MaskedInputProps) {
  return (
    <Input
      {...props}
      onChange={(event) => {
        event.target.value = mask(event.target.value)
        onChange?.(event)
      }}
    />
  )
}
