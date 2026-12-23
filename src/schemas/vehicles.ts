import { z } from 'zod'
import { isValidChassis, isValidPlate, isValidRenavam, normalizeChassis, normalizePlate, normalizeRenavam } from '@/lib/br/vehicle'
import { ACQUISITION_TYPES, FUEL_TYPES, VEHICLE_STATUS } from '@/lib/labels'
import { enumOrNull, optionalDate, optionalInt, optionalMoney, optionalText, requiredEnum, requiredInt, requiredText } from './common'

const maxYear = () => new Date().getFullYear() + 1

export const vehicleSchema = z
  .object({
    vehicle_type_id: z.uuid({ message: 'Selecione o tipo de veículo.' }),
    brand: requiredText('a marca', 60),
    model: requiredText('o modelo', 80),
    version: optionalText(120),
    manufacture_year: requiredInt('Ano de fabricação', 1980, 2100).refine((n) => n <= maxYear(), 'Ano de fabricação no futuro.'),
    model_year: requiredInt('Ano/modelo', 1980, 2100),
    color: requiredText('a cor', 40),
    plate: z.string().trim().refine(isValidPlate, 'Placa inválida (ABC1234 ou ABC1D23).').transform(normalizePlate),
    renavam: z
      .string()
      .trim()
      .refine((v) => v === '' || isValidRenavam(v), 'Renavam inválido.')
      .transform((v) => (v === '' ? null : normalizeRenavam(v))),
    chassis: z
      .string()
      .trim()
      .refine((v) => v === '' || isValidChassis(v), 'Chassi deve ter 17 caracteres (sem I, O e Q).')
      .transform((v) => (v === '' ? null : normalizeChassis(v))),
    fuel: requiredEnum(FUEL_TYPES, 'Combustível inválido.'),
    engine: optionalText(40),
    odometer_km: optionalInt('Quilometragem', 0, 3_000_000).transform((n) => n ?? 0),
    licensing_due_date: optionalDate,
    ipva_due_date: optionalDate,
    has_insurance: z.boolean(),
    insurer: optionalText(120),
    insurance_policy_number: optionalText(60),
    insurance_due_date: optionalDate,
    acquisition_date: optionalDate,
    acquisition_value: optionalMoney,
    acquisition_type: enumOrNull(ACQUISITION_TYPES, 'Forma de aquisição inválida.'),
    acquisition_notes: optionalText(2000),
    status: requiredEnum(VEHICLE_STATUS, 'Situação inválida.'),
    notes: optionalText(2000),
  })
  .superRefine((v, ctx) => {
    if (v.model_year < v.manufacture_year || v.model_year > v.manufacture_year + 1) {
      ctx.addIssue({ code: 'custom', path: ['model_year'], message: 'Ano/modelo deve ser igual ao de fabricação ou o seguinte.' })
    }
    if (v.has_insurance) {
      if (!v.insurer) ctx.addIssue({ code: 'custom', path: ['insurer'], message: 'Informe a seguradora.' })
      if (!v.insurance_due_date) ctx.addIssue({ code: 'custom', path: ['insurance_due_date'], message: 'Informe o vencimento do seguro.' })
    }
  })

export type VehicleInput = z.input<typeof vehicleSchema>
export type VehicleData = z.output<typeof vehicleSchema>

export const VEHICLE_STEPS = [
  { title: 'Identificação', fields: ['vehicle_type_id', 'brand', 'model', 'version', 'manufacture_year', 'model_year', 'color', 'plate', 'renavam', 'chassis', 'fuel', 'engine', 'odometer_km'] },
  { title: 'Documentação', fields: ['licensing_due_date', 'ipva_due_date', 'has_insurance', 'insurer', 'insurance_policy_number', 'insurance_due_date'] },
  { title: 'Aquisição e situação', fields: ['acquisition_date', 'acquisition_value', 'acquisition_type', 'acquisition_notes', 'status', 'notes'] },
] as const satisfies readonly { title: string; fields: readonly (keyof VehicleInput)[] }[]
