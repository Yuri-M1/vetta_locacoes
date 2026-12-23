'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'
import { toggleVehicleTypeAction } from '@/modules/vehicle-types/actions'

export function ToggleVehicleType({ id, name, active }: { id: string; name: string; active: boolean }) {
  const [pending, startTransition] = useTransition()
  return (
    <Switch
      checked={active}
      disabled={pending}
      aria-label={`${active ? 'Desativar' : 'Ativar'} ${name}`}
      onCheckedChange={(checked) =>
        startTransition(async () => {
          const result = await toggleVehicleTypeAction(id, checked)
          if (result.ok) toast.success(result.message)
          else toast.error(result.error)
        })
      }
    />
  )
}
