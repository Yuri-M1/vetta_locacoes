'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'
import { NativeSelect } from '@/components/forms/native-select'

/** Seleção que grava um parâmetro na URL (filtros de listas e relatórios). */
export function UrlSelect({ param, label, allLabel, options, className }: {
  param: string
  label: string
  allLabel: string
  options: { value: string; label: string }[]
  className?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [pending, startTransition] = useTransition()
  return (
    <NativeSelect
      aria-label={label}
      className={className}
      value={params.get(param) ?? ''}
      disabled={pending}
      onChange={(e) => {
        const sp = new URLSearchParams(window.location.search)
        if (e.target.value) sp.set(param, e.target.value)
        else sp.delete(param)
        sp.delete('pagina')
        startTransition(() => router.replace(`${pathname}${sp.size ? `?${sp}` : ''}`, { scroll: false }))
      }}
    >
      <option value="">{allLabel}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </NativeSelect>
  )
}
