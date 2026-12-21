import { describe, expect, it } from 'vitest'
import {
  formatRentalNumber, isOpenRental, isPreActive, isRunning, lastFirstDueDate, receivableSituation, recurrenceLabel, weekdayOf,
} from '@/lib/rentals'
import { toMoneyInput } from '@/lib/br/money'
import { emptyRental } from '@/modules/rentals/form-values'
import { amendSchema, closeSchema, rentalSchema, type RentalInput } from '@/schemas/rentals'

const DRIVER = '11111111-1111-4111-8111-111111111111'
const VEHICLE = '22222222-2222-4222-8222-222222222222'

function rental(over: Partial<RentalInput> = {}): RentalInput {
  return {
    ...emptyRental('2027-01-04', { driverId: DRIVER, vehicleId: VEHICLE }),
    expected_end_date: '2027-04-04',
    rent_amount: '650,00',
    ...over,
  }
}

function issues(input: RentalInput) {
  const r = rentalSchema.safeParse(input)
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path.join('.'), i.message]))
}

describe('Números e rótulos de locação', () => {
  it('formata o número da locação', () => {
    expect(formatRentalNumber(12)).toBe('LOC-000012')
    expect(formatRentalNumber(1234567)).toBe('LOC-1234567')
    expect(formatRentalNumber(null)).toBe('—')
  })
  it('descreve a recorrência semanal pelo dia da semana', () => {
    expect(weekdayOf('2027-01-04')).toBe('segunda-feira')
    expect(recurrenceLabel('semanal', '2027-01-04')).toBe('Toda segunda-feira')
    expect(recurrenceLabel('semanal', '2027-01-09')).toBe('Todo sábado')
  })
  it('descreve a recorrência mensal e avisa sobre o fim do mês', () => {
    expect(recurrenceLabel('mensal', '2027-01-10')).toBe('Todo dia 10')
    expect(recurrenceLabel('mensal', '2027-01-31')).toBe('Todo dia 31 (ou o último dia do mês)')
    expect(recurrenceLabel('mensal', '')).toBe('')
  })
})

describe('Primeiro vencimento', () => {
  it('semanal: até a véspera do fim da primeira semana', () => {
    expect(lastFirstDueDate('2027-01-04', 'semanal')).toBe('2027-01-11')
    expect(lastFirstDueDate('2027-12-28', 'semanal')).toBe('2028-01-04')
  })
  it('mensal: um mês menos um dia, com ajuste ao fim do mês como no PostgreSQL', () => {
    expect(lastFirstDueDate('2027-01-10', 'mensal')).toBe('2027-02-10')
    expect(lastFirstDueDate('2027-01-31', 'mensal')).toBe('2027-02-28')
    expect(lastFirstDueDate('2028-01-31', 'mensal')).toBe('2028-02-29')
    expect(lastFirstDueDate('2027-12-15', 'mensal')).toBe('2028-01-15')
  })
})

describe('Situação da parcela', () => {
  it('em aberto com vencimento passado fica vencida', () => {
    expect(receivableSituation('em_aberto', '2027-01-03', '2027-01-04')).toBe('vencido')
    expect(receivableSituation('em_aberto', '2027-01-04', '2027-01-04')).toBe('em_aberto')
    expect(receivableSituation('pago', '2026-12-01', '2027-01-04')).toBe('pago')
    expect(receivableSituation('cancelado', '2026-12-01', '2027-01-04')).toBe('cancelado')
  })
})

describe('Status da locação', () => {
  it('classifica abertas, pré-ativas e em andamento', () => {
    expect(isOpenRental('pre_cadastro')).toBe(true)
    expect(isOpenRental('suspensa')).toBe(true)
    expect(isOpenRental('encerrada')).toBe(false)
    expect(isPreActive('aguardando_assinatura')).toBe(true)
    expect(isPreActive('ativa')).toBe(false)
    expect(isRunning('suspensa')).toBe(true)
    expect(isRunning('pre_cadastro')).toBe(false)
  })
})

describe('Formulário de locação', () => {
  it('aceita uma locação semanal válida e converte valores', () => {
    const r = rentalSchema.safeParse(rental({ fee_amount: '25,50', km_limit: '1500', excess_km_fee: '0,80' }))
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.rent_amount).toBe(650)
      expect(r.data.fee_amount).toBe(25.5)
      expect(r.data.discount_amount).toBe(0)
      expect(r.data.km_limit).toBe(1500)
      expect(r.data.excess_km_fee).toBe(0.8)
    }
  })
  it('exige término depois do início', () => {
    expect(issues(rental({ expected_end_date: '2027-01-04' }))).toHaveProperty('expected_end_date')
  })
  it('primeiro vencimento depois do início e no máximo ao fim do primeiro período (pagamento após o uso)', () => {
    expect(issues(rental({ first_due_date: '2027-01-11' }))).not.toHaveProperty('first_due_date')
    expect(issues(rental({ first_due_date: '2027-01-08' }))).not.toHaveProperty('first_due_date')
    expect(issues(rental({ first_due_date: '2027-01-12' })).first_due_date).toBe('O primeiro vencimento deve ficar entre 05/01/2027 e 11/01/2027 (pagamento após o uso).')
    expect(issues(rental({ first_due_date: '2027-01-04' }))).toHaveProperty('first_due_date')
    expect(issues(rental({ first_due_date: '2027-01-03' }))).toHaveProperty('first_due_date')
    expect(issues(rental({ billing_period: 'mensal', first_due_date: '2027-02-03' }))).not.toHaveProperty('first_due_date')
  })
  it('não aceita desconto maior que o valor cobrado', () => {
    expect(issues(rental({ discount_amount: '700,00' }))).toHaveProperty('discount_amount')
    expect(issues(rental({ fee_amount: '60,00', discount_amount: '700,00' }))).not.toHaveProperty('discount_amount')
  })
  it('franquia e km excedente andam juntos', () => {
    expect(issues(rental({ km_limit: '1500' }))).toHaveProperty('excess_km_fee')
    expect(issues(rental({ excess_km_fee: '0,80' }))).toHaveProperty('km_limit')
  })
  it('exige motorista, veículo e aluguel', () => {
    const e = issues(rental({ driver_id: '', vehicle_id: '', rent_amount: '' }))
    expect(e).toHaveProperty('driver_id')
    expect(e).toHaveProperty('vehicle_id')
    expect(e).toHaveProperty('rent_amount')
  })
  it('converte valores do banco para o campo de dinheiro', () => {
    expect(toMoneyInput(650)).toBe('650,00')
    expect(toMoneyInput(null)).toBe('')
  })
})

describe('Operações', () => {
  it('encerramento exige km e situação do veículo', () => {
    expect(closeSchema.safeParse({ end_date: '2027-02-01', odometer_end: '', vehicle_status: 'disponivel', notes: '' }).success).toBe(false)
    expect(closeSchema.safeParse({ end_date: '2027-02-01', odometer_end: '50100', vehicle_status: 'em_manutencao', notes: '' }).success).toBe(true)
    expect(closeSchema.safeParse({ end_date: '2027-02-01', odometer_end: '50100', vehicle_status: 'locado', notes: '' }).success).toBe(false)
  })
  it('aditamento exige descrição', () => {
    const base = { effective: '2027-02-01', billing_period: 'semanal', rent_amount: '700,00', fee_amount: '', discount_amount: '' }
    expect(amendSchema.safeParse({ ...base, notes: '' }).success).toBe(false)
    expect(amendSchema.safeParse({ ...base, notes: 'Reajuste anual' }).success).toBe(true)
  })
})
