import { z } from 'zod'
import { VEHICLE_BASE_KINDS } from '@/lib/labels'
import { optionalInt, optionalText, requiredEnum, requiredText } from './common'

export const vehicleTypeSchema = z.object({
  name: requiredText('o nome', 60).refine((v) => v.length >= 2, 'Mínimo de 2 caracteres.'),
  description: optionalText(300),
  base_kind: requiredEnum(VEHICLE_BASE_KINDS, 'Selecione a categoria base.'),
  sort_order: optionalInt('Ordem', 0, 9999).transform((n) => n ?? 100),
  active: z.boolean(),
})
export type VehicleTypeInput = z.input<typeof vehicleTypeSchema>
export type VehicleTypeData = z.output<typeof vehicleTypeSchema>
