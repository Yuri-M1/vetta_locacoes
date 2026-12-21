'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { toggleMaintenanceCategoryAction } from '@/modules/maintenance/actions'

export function ToggleActive({ id, name, active }: { id: string; name: string; active: boolean }) {
  const [pending, startTransition] = useTransition()
  return (
    <Switch
      checked={active}
      disabled={pending}
      aria-label={`${active ? 'Desativar' : 'Ativar'} ${name}`}
      onCheckedChange={(checked) =>
        startTransition(async () => {
          const result = await toggleMaintenanceCategoryAction(id, checked)
          if (result.ok) toast.success(result.message)
          else toast.error(result.error)
        })
      }
    />
  )
}
