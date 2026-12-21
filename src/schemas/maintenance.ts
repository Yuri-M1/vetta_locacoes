import { z } from 'zod'
import { MAINTENANCE_KINDS, PAYMENT_METHODS } from '@/lib/labels'
import {
  enumOrNull, moneyOrZero, optionalDate, optionalInt, optionalText, requiredDate, requiredEnum, requiredText,
} from './common'

export const maintenanceCategorySchema = z.object({
  name: requiredText('o nome', 80),
  description: optionalText(500),
  kind: requiredEnum(MAINTENANCE_KINDS, 'Selecione o tipo.'),
  interval_km: optionalInt('Intervalo em km', 500, 200_000),
  interval_months: optionalInt('Intervalo em meses', 1, 60),
  active: z.boolean(),
})
export type MaintenanceCategoryInput = z.input<typeof maintenanceCategorySchema>
export type MaintenanceCategoryData = z.output<typeof maintenanceCategorySchema>

export const maintenanceRecordSchema = z
  .object({
    vehicle_id: z.uuid({ message: 'Selecione o veículo.' }),
    rental_id: z.union([z.uuid(), z.literal('')]).transform((v) => (v === '' ? null : v)),
    category_id: z.uuid({ message: 'Selecione a categoria.' }),
    kind: requiredEnum(MAINTENANCE_KINDS, 'Selecione o tipo.'),
    description: requiredText('a descrição', 500),
    service_date: requiredDate('a data da manutenção'),
    odometer_km: optionalInt('Quilometragem', 0, 3_000_000),
    supplier: optionalText(150),
    labor_amount: moneyOrZero,
    parts_amount: moneyOrZero,
    payment_method: enumOrNull(PAYMENT_METHODS, 'Forma de pagamento inválida.'),
    payment_status: z.enum(['pendente', 'pago'], { message: 'Selecione a situação do pagamento.' }),
    due_date: optionalDate,
    paid_on: optionalDate,
    notes: optionalText(2000),
  })
  .superRefine((v, ctx) => {
    if (v.payment_status === 'pago' && !v.paid_on) {
      ctx.addIssue({ code: 'custom', path: ['paid_on'], message: 'Informe a data do pagamento.' })
    }
    if (v.labor_amount + v.parts_amount > 1_000_000) {
      ctx.addIssue({ code: 'custom', path: ['parts_amount'], message: 'Valor total acima do limite.' })
    }
  })
export type MaintenanceRecordInput = z.input<typeof maintenanceRecordSchema>
export type MaintenanceRecordData = z.output<typeof maintenanceRecordSchema>

export const cancelSchema = z.object({ reason: requiredText('o motivo do cancelamento', 300) })
