import { describe, expect, it } from 'vitest'
import { inteiroPorExtenso, valorPorExtenso } from '@/lib/br/extenso'
import { addDays, isValidISODate, parsePeriod, periodLabel, presetRange } from '@/lib/periods'
import { receivableSituation } from '@/lib/rentals'
import { emptyExpense, expenseToForm } from '@/modules/finance/form-values'
import { emptyMaintenance } from '@/modules/maintenance/form-values'
import { parseReportFilters, reportQueryString, sumMoney } from '@/modules/reports/types'
import { formatCell } from '@/modules/reports/format'
import { adjustmentSchema, depositSchema, expenseSchema, paymentSchema, reverseSchema } from '@/schemas/finance'
import { maintenanceRecordSchema } from '@/schemas/maintenance'

const VEHICLE = '22222222-2222-4222-8222-222222222222'
const CATEGORY = '33333333-3333-4333-8333-333333333333'

describe('valor por extenso (recibos)', () => {
  it('escreve inteiros', () => {
    expect(inteiroPorExtenso(0)).toBe('zero')
    expect(inteiroPorExtenso(1)).toBe('um')
    expect(inteiroPorExtenso(100)).toBe('cem')
    expect(inteiroPorExtenso(101)).toBe('cento e um')
    expect(inteiroPorExtenso(1001)).toBe('mil e um')
    expect(inteiroPorExtenso(2500)).toBe('dois mil e quinhentos')
  })

  it('escreve valores em reais e centavos', () => {
    expect(valorPorExtenso(1)).toBe('um real')
    expect(valorPorExtenso(0.01)).toBe('um centavo')
    expect(valorPorExtenso(650)).toBe('seiscentos e cinquenta reais')
    expect(valorPorExtenso(1250.5)).toBe('mil duzentos e cinquenta reais e cinquenta centavos')
    expect(valorPorExtenso(1000000)).toBe('um milhão de reais')
  })
})

describe('períodos de análise', () => {
  it('calcula os períodos pré-definidos', () => {
    expect(presetRange('mes', '2027-02-15')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(presetRange('mes_anterior', '2027-01-10')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(presetRange('30d', '2027-01-30')).toEqual({ from: '2027-01-01', to: '2027-01-30' })
    expect(presetRange('12m', '2027-01-10')).toEqual({ from: '2026-02-01', to: '2027-01-31' })
    expect(presetRange('ano', '2027-06-01')).toEqual({ from: '2027-01-01', to: '2027-12-31' })
  })

  it('valida datas e soma dias', () => {
    expect(isValidISODate('2027-02-29')).toBe(false)
    expect(isValidISODate('2028-02-29')).toBe(true)
    expect(isValidISODate('29/02/2028')).toBe(false)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('lê o período da URL com padrões seguros', () => {
    expect(parsePeriod({}, '2027-03-10')).toEqual({ from: '2027-03-01', to: '2027-03-31', preset: 'mes' })
    expect(parsePeriod({ periodo: 'personalizado', de: '2027-01-05', ate: '2027-01-20' }, '2027-03-10'))
      .toEqual({ from: '2027-01-05', to: '2027-01-20', preset: 'personalizado' })
    // Datas invertidas ou inválidas caem no padrão.
    expect(parsePeriod({ periodo: 'personalizado', de: '2027-02-01', ate: '2027-01-01' }, '2027-03-10').preset).toBe('mes')
    expect(parsePeriod({ periodo: 'xyz' }, '2027-03-10').preset).toBe('mes')
    expect(periodLabel({ from: '2027-01-05', to: '2027-01-20', preset: 'personalizado' })).toBe('05/01/2027 a 20/01/2027')
  })
})

describe('situação da parcela', () => {
  it('parcela parcialmente paga com vencimento passado aparece como vencida', () => {
    expect(receivableSituation('parcialmente_pago', '2027-01-03', '2027-01-04')).toBe('vencido')
    expect(receivableSituation('parcialmente_pago', '2027-01-10', '2027-01-04')).toBe('parcialmente_pago')
  })
})

describe('schemas financeiros', () => {
  const payment = { paid_on: '2027-01-04', amount: '650,00', method: 'pix', reference: '', notes: '', fine: '', interest: '', discount: '', discount_reason: '' }

  it('aceita recebimento simples e converte valores', () => {
    const r = paymentSchema.safeParse(payment)
    expect(r.success).toBe(true)
    if (r.success) expect(r.data).toMatchObject({ amount: 650, fine: 0, interest: 0, discount: 0, reference: null })
  })

  it('exige motivo do desconto', () => {
    expect(paymentSchema.safeParse({ ...payment, discount: '10,00' }).success).toBe(false)
    expect(paymentSchema.safeParse({ ...payment, discount: '10,00', discount_reason: 'Acordo de pagamento' }).success).toBe(true)
  })

  it('exige forma de pagamento e valor', () => {
    expect(paymentSchema.safeParse({ ...payment, method: '' }).success).toBe(false)
    expect(paymentSchema.safeParse({ ...payment, amount: '' }).success).toBe(false)
  })

  it('ajuste e estorno exigem motivo', () => {
    expect(adjustmentSchema.safeParse({ kind: 'juros', amount: '5,00', reason: '', adjusted_on: '2027-01-04' }).success).toBe(false)
    expect(adjustmentSchema.safeParse({ kind: 'juros', amount: '5,00', reason: 'Atraso combinado', adjusted_on: '2027-01-04' }).success).toBe(true)
    expect(reverseSchema.safeParse({ reason: 'ok' }).success).toBe(false)
    expect(reverseSchema.safeParse({ reason: 'Lançado em duplicidade' }).success).toBe(true)
  })

  it('caução: desconto exige justificativa; recebimento exige forma de pagamento', () => {
    const base = { amount: '500,00', moved_on: '2027-01-04', method: '', reason: '' }
    expect(depositSchema.safeParse({ ...base, kind: 'desconto' }).success).toBe(false)
    expect(depositSchema.safeParse({ ...base, kind: 'desconto', reason: 'Avaria no para-choque' }).success).toBe(true)
    expect(depositSchema.safeParse({ ...base, kind: 'recebimento' }).success).toBe(false)
    expect(depositSchema.safeParse({ ...base, kind: 'recebimento', method: 'pix' }).success).toBe(true)
  })

  it('despesa paga exige data do pagamento; veículo vazio é operação geral', () => {
    const e = { ...emptyExpense('2027-01-04'), category: 'seguro' as const, description: 'Seguro frota', amount: '1.200,00' }
    const ok = expenseSchema.safeParse(e)
    expect(ok.success).toBe(true)
    if (ok.success) expect(ok.data).toMatchObject({ vehicle_id: null, amount: 1200, status: 'pendente' })
    expect(expenseSchema.safeParse({ ...e, status: 'pago' }).success).toBe(false)
    expect(expenseSchema.safeParse({ ...e, status: 'pago', paid_on: '2027-01-04' }).success).toBe(true)
  })

  it('converte despesa do banco para o formulário', () => {
    const form = expenseToForm({
      id: 'x', number: 1, category: 'ipva', vehicle_id: VEHICLE, description: 'IPVA', competence_date: '2027-01-10', due_date: null,
      amount: 1530.4, status: 'pago', paid_on: '2027-01-10', payment_method: 'boleto', supplier: null, notes: null,
      cancel_reason: null, canceled_at: null, created_at: '', created_by: null, updated_at: '', updated_by: null,
    } as Parameters<typeof expenseToForm>[0])
    expect(form).toMatchObject({ amount: '1.530,40', status: 'pago', due_date: '', supplier: '' })
  })
})

describe('manutenção', () => {
  const base = { ...emptyMaintenance('2027-01-04', VEHICLE), category_id: CATEGORY, description: 'Troca de óleo e filtro', labor_amount: '80,00', parts_amount: '150,00' }

  it('aceita registro pago e converte valores', () => {
    const r = maintenanceRecordSchema.safeParse(base)
    expect(r.success).toBe(true)
    if (r.success) expect(r.data).toMatchObject({ labor_amount: 80, parts_amount: 150, rental_id: null, odometer_km: null })
  })

  it('pago exige data do pagamento; a pagar não', () => {
    expect(maintenanceRecordSchema.safeParse({ ...base, paid_on: '' }).success).toBe(false)
    expect(maintenanceRecordSchema.safeParse({ ...base, payment_status: 'pendente', paid_on: '' }).success).toBe(true)
  })

  it('exige veículo e categoria', () => {
    expect(maintenanceRecordSchema.safeParse({ ...base, vehicle_id: '' }).success).toBe(false)
    expect(maintenanceRecordSchema.safeParse({ ...base, category_id: '' }).success).toBe(false)
  })
})

describe('relatórios', () => {
  it('descarta filtros inválidos ou não aceitos pelo tipo', () => {
    const f = parseReportFilters({ relatorio: 'veiculos', motorista: '11111111-1111-4111-8111-111111111111', veiculo: 'abc' }, '2027-01-10')
    expect(f.type).toBe('veiculos')
    expect(f.driverId).toBeUndefined()
    expect(f.vehicleId).toBeUndefined()
    expect(parseReportFilters({ relatorio: 'xyz' }, '2027-01-10').type).toBe('resumo')
    expect(parseReportFilters({ relatorio: 'receber', situacao: 'vencidas', locacao: 'LOC-000012' }, '2027-01-10'))
      .toMatchObject({ situation: 'vencidas', rentalNumber: 12 })
  })

  it('monta a query string preservando o período personalizado', () => {
    const f = parseReportFilters({ relatorio: 'despesas', periodo: 'personalizado', de: '2027-01-01', ate: '2027-01-31', categoria: 'e:seguro' }, '2027-03-01')
    expect(reportQueryString(f, { formato: 'pdf' })).toBe('relatorio=despesas&periodo=personalizado&de=2027-01-01&ate=2027-01-31&categoria=e%3Aseguro&formato=pdf')
  })

  it('soma dinheiro em centavos e formata células', () => {
    expect(sumMoney([0.1, 0.2, null])).toBe(0.3)
    expect(formatCell({ key: 'v', label: 'V', type: 'money' }, 1234.5)).toMatch(/^R\$\s1\.234,50$/)
    expect(formatCell({ key: 'd', label: 'D', type: 'date' }, '2027-01-04')).toBe('04/01/2027')
    expect(formatCell({ key: 'p', label: 'P', type: 'percent' }, 12.345)).toBe('12,35%')
  })
})
