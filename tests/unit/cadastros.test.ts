import { describe, expect, it } from 'vitest'
import {
  formatPlate, isMercosulPlate, isValidChassis, isValidPlate, isValidRenavam, normalizePlate, normalizeRenavam,
} from '@/lib/br/vehicle'
import { addDaysISO, daysBetween, expiryState, isValidCnhNumber } from '@/lib/br/cnh'
import { todayISO } from '@/lib/br/date'
import { driverSchema, type DriverInput } from '@/schemas/drivers'
import { vehicleSchema, type VehicleInput } from '@/schemas/vehicles'
import { maintenanceCategorySchema } from '@/schemas/maintenance'

describe('Placa', () => {
  it('aceita padrão antigo e Mercosul, com ou sem hífen', () => {
    expect(isValidPlate('ABC-1234')).toBe(true)
    expect(isValidPlate('abc1d23')).toBe(true)
    expect(isValidPlate('AB1234')).toBe(false)
    expect(isValidPlate('1BC1234')).toBe(false)
    expect(isValidPlate('ABC12345')).toBe(false)
  })
  it('normaliza e formata', () => {
    expect(normalizePlate(' bra-2e19 ')).toBe('BRA2E19')
    expect(formatPlate('ABC1234')).toBe('ABC-1234')
    expect(formatPlate('BRA2E19')).toBe('BRA2E19')
    expect(isMercosulPlate('BRA2E19')).toBe(true)
    expect(isMercosulPlate('ABC1234')).toBe(false)
  })
})

describe('Renavam', () => {
  it('valida o dígito verificador', () => {
    expect(isValidRenavam('01234567897')).toBe(true)
    expect(isValidRenavam('09876543216')).toBe(true)
    expect(isValidRenavam('01234567890')).toBe(false)
    expect(isValidRenavam('00000000000')).toBe(false)
  })
  it('completa Renavam antigo de 9 dígitos com zeros', () => {
    expect(normalizeRenavam('234567897')).toBe('00234567897')
  })
})

describe('Chassi', () => {
  it('exige 17 caracteres sem I, O e Q', () => {
    expect(isValidChassis('9BWZZZ377VT004251')).toBe(true)
    expect(isValidChassis('9bwzzz377vt004251')).toBe(true)
    expect(isValidChassis('9BWZZZ377VT00425')).toBe(false)
    expect(isValidChassis('9BWZZZ377VT00425O')).toBe(false)
    expect(isValidChassis('9BWZZZ377VT00425I')).toBe(false)
    expect(isValidChassis('9BWZZZ377VT0042511')).toBe(false)
  })
})

describe('CNH e vencimentos', () => {
  it('valida o formato da CNH', () => {
    expect(isValidCnhNumber('02650306461')).toBe(true)
    expect(isValidCnhNumber('1234567890')).toBe(false)
    expect(isValidCnhNumber('11111111111')).toBe(false)
  })
  it('classifica vencimentos pela antecedência configurada', () => {
    expect(expiryState('2026-12-19', '2026-12-20', 30)).toBe('vencida')
    expect(expiryState('2026-12-20', '2026-12-20', 30)).toBe('vencendo')
    expect(expiryState('2027-01-19', '2026-12-20', 30)).toBe('vencendo')
    expect(expiryState('2027-01-20', '2026-12-20', 30)).toBe('ok')
    expect(expiryState(null, '2026-12-20', 30)).toBeNull()
  })
  it('soma dias atravessando ano e mês', () => {
    expect(addDaysISO('2026-12-20', 30)).toBe('2027-01-19')
    expect(addDaysISO('2028-02-28', 1)).toBe('2028-02-29')
    expect(daysBetween('2026-12-20', '2027-01-19')).toBe(30)
  })
})

const yearsAgo = (n: number, extraDays = 0) => {
  const [y, m, d] = todayISO().split('-')
  return addDaysISO(`${Number(y) - n}-${m}-${d}`, extraDays)
}

const driver: DriverInput = {
  full_name: 'Maria da Silva', cpf: '529.982.247-25', rg: '', rg_issuer: '', birth_date: yearsAgo(30), marital_status: '',
  email: ' Maria@Exemplo.com ', mobile_phone: '(11) 98765-4321', whatsapp: '', address_zip: '', address_street: '',
  address_number: '', address_complement: '', address_district: '', address_city: '', address_state: '',
  cnh_number: '02650306461', cnh_category: 'B', cnh_expiry_date: '2030-01-01', cnh_ear: true, apps: ['uber', '99'],
  experience_years: '3', status: 'ativo', status_reason: '', notes: '',
}

describe('Cadastro de motorista', () => {
  it('normaliza CPF, celular e e-mail', () => {
    const r = driverSchema.parse(driver)
    expect(r.cpf).toBe('52998224725')
    expect(r.mobile_phone).toBe('+5511987654321')
    expect(r.email).toBe('maria@exemplo.com')
    expect(r.experience_years).toBe(3)
    expect(r.whatsapp).toBeNull()
  })
  it('rejeita CPF inválido, menor de idade e nome sem sobrenome', () => {
    expect(driverSchema.safeParse({ ...driver, cpf: '529.982.247-24' }).success).toBe(false)
    expect(driverSchema.safeParse({ ...driver, birth_date: yearsAgo(18, 1) }).success).toBe(false)
    expect(driverSchema.safeParse({ ...driver, birth_date: yearsAgo(18) }).success).toBe(true)
    expect(driverSchema.safeParse({ ...driver, full_name: 'Maria' }).success).toBe(false)
  })
  it('exige motivo para bloqueio', () => {
    const r = driverSchema.safeParse({ ...driver, status: 'bloqueado' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].path).toEqual(['status_reason'])
    expect(driverSchema.safeParse({ ...driver, status: 'bloqueado', status_reason: 'Pendência financeira' }).success).toBe(true)
  })
})

const vehicle: VehicleInput = {
  vehicle_type_id: '7f1d3b52-2c55-4f0e-9a43-5c1d8e2b6a10', brand: 'Chevrolet', model: 'Onix', version: '1.0 Turbo', manufacture_year: '2023', model_year: '2024', color: 'Prata',
  plate: 'bra-2e19', renavam: '01234567897', chassis: '9bwzzz377vt004251', fuel: 'flex', engine: '', odometer_km: '38.500',
  licensing_due_date: '', ipva_due_date: '', has_insurance: false, insurer: '', insurance_policy_number: '',
  insurance_due_date: '', acquisition_date: '', acquisition_value: '85.900,00', acquisition_type: 'financiado',
  acquisition_notes: '', status: 'disponivel', notes: '',
}

describe('Cadastro de veículo', () => {
  it('normaliza placa, chassi, quilometragem e valor', () => {
    const r = vehicleSchema.parse(vehicle)
    expect(r.plate).toBe('BRA2E19')
    expect(r.chassis).toBe('9BWZZZ377VT004251')
    expect(r.odometer_km).toBe(38500)
    expect(r.acquisition_value).toBe(85900)
    expect(r.manufacture_year).toBe(2023)
  })
  it('exige o tipo de veículo', () => {
    const r = vehicleSchema.safeParse({ ...vehicle, vehicle_type_id: '' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]).toMatchObject({ path: ['vehicle_type_id'], message: 'Selecione o tipo de veículo.' })
  })
  it('aceita Renavam e chassi em branco', () => {
    const r = vehicleSchema.parse({ ...vehicle, renavam: '', chassis: '', odometer_km: '' })
    expect(r.renavam).toBeNull()
    expect(r.chassis).toBeNull()
    expect(r.odometer_km).toBe(0)
  })
  it('valida ano/modelo e Renavam', () => {
    expect(vehicleSchema.safeParse({ ...vehicle, model_year: '2025' }).success).toBe(false)
    expect(vehicleSchema.safeParse({ ...vehicle, model_year: '2022' }).success).toBe(false)
    expect(vehicleSchema.safeParse({ ...vehicle, renavam: '01234567890' }).success).toBe(false)
  })
  it('exige seguradora e vencimento quando há seguro', () => {
    const r = vehicleSchema.safeParse({ ...vehicle, has_insurance: true })
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual(['insurance_due_date', 'insurer'])
    expect(vehicleSchema.safeParse({ ...vehicle, has_insurance: true, insurer: 'Porto', insurance_due_date: '2027-06-01' }).success).toBe(true)
  })
})

describe('Categoria de manutenção', () => {
  it('converte intervalos e valida limites', () => {
    const base = { name: 'Troca de óleo', description: '', kind: 'preventiva', interval_km: '10.000', interval_months: '6', active: true }
    const r = maintenanceCategorySchema.parse(base)
    expect(r.interval_km).toBe(10000)
    expect(r.interval_months).toBe(6)
    expect(maintenanceCategorySchema.safeParse({ ...base, interval_km: '100' }).success).toBe(false)
    expect(maintenanceCategorySchema.safeParse({ ...base, kind: 'outro' }).success).toBe(false)
  })
})
