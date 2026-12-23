import { z } from 'zod'
import { parseBRL } from '@/lib/br/money'
import { SIMULATION_COST_FREQUENCIES } from '@/lib/labels'
import { moneyOrZero, optionalText, requiredEnum, requiredInt, requiredMoney, requiredText } from './common'

const MAX_VALUE = 10_000_000

/** Número decimal digitado ("2", "2,5", "1,00") dentro de um intervalo. */
const decimalInRange = (label: string, min: number, max: number, maxLabel: string) =>
  z
    .string()
    .trim()
    .min(1, `Informe ${label}.`)
    .transform((v, ctx) => {
      const n = Number(v.replace(/\./g, '').replace(',', '.'))
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: 'custom', message: `Informe um número entre ${String(min).replace('.', ',')} e ${maxLabel}.` })
        return z.NEVER
      }
      return Math.round(n * 100) / 100
    })

export const simulationCostSchema = z
  .object({
    label: requiredText('a descrição', 80).refine((v) => v.length >= 2, 'Informe a descrição.'),
    amount: z
      .string()
      .trim()
      .min(1, 'Informe o valor.')
      .transform((v, ctx) => {
        const n = parseBRL(v)
        if (n === null || n < 0 || n > MAX_VALUE) {
          ctx.addIssue({ code: 'custom', message: 'Valor inválido.' })
          return z.NEVER
        }
        return n
      }),
    frequency: requiredEnum(SIMULATION_COST_FREQUENCIES, 'Selecione a periodicidade.'),
  })
  .superRefine((v, ctx) => {
    if (v.frequency === 'percentual' && v.amount > 100) {
      ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Informe um percentual até 100.' })
    }
  })

export const simulationSchema = z
  .object({
    vehicle_type_id: z.uuid({ message: 'Selecione o tipo de veículo.' }),
    vehicle_model: requiredText('o modelo do veículo', 150).refine((v) => v.length >= 2, 'Informe o modelo do veículo.'),
    model_year: requiredInt('o ano', 1950, 2100),
    app_category: requiredText('a categoria ou o uso', 80).refine((v) => v.length >= 2, 'Informe a categoria ou o uso.'),
    fipe_value: requiredMoney('o valor FIPE', MAX_VALUE),
    fipe_code: optionalText(20),
    fipe_reference: optionalText(40),
    purchase_price: requiredMoney('o valor de compra', MAX_VALUE),
    ipva_annual: moneyOrZero,
    licensing_annual: moneyOrZero,
    insurance_annual: moneyOrZero,
    tracker_annual: moneyOrZero,
    oil_annual: moneyOrZero,
    suspension_annual: moneyOrZero,
    tires_annual: moneyOrZero,
    other_costs: z.array(simulationCostSchema).max(20, 'Informe no máximo 20 outras despesas.'),
    weekly_rent: requiredMoney('o aluguel semanal', 100_000),
    idle_days_month: decimalInRange('os dias parados por mês', 0, 29.9, '29,9'),
    benchmark_rate: decimalInRange('a rentabilidade da aplicação', 0, 10, '10'),
    depreciation_annual_pct: decimalInRange('a desvalorização anual', 0, 50, '50'),
    notes: optionalText(2000),
  })
  .superRefine((v, ctx) => {
    const percent = v.other_costs.filter((c) => c.frequency === 'percentual').reduce((s, c) => s + c.amount, 0)
    if (percent >= 100) {
      ctx.addIssue({ code: 'custom', path: ['other_costs'], message: 'A soma das despesas em % do aluguel precisa ser menor que 100%.' })
    }
  })

export type SimulationInput = z.input<typeof simulationSchema>
export type SimulationData = z.output<typeof simulationSchema>

export const EMPTY_SIMULATION: SimulationInput = {
  vehicle_type_id: '',
  vehicle_model: '',
  model_year: '',
  app_category: '',
  fipe_value: '',
  fipe_code: '',
  fipe_reference: '',
  purchase_price: '',
  ipva_annual: '',
  licensing_annual: '',
  insurance_annual: '',
  tracker_annual: '',
  oil_annual: '',
  suspension_annual: '',
  tires_annual: '',
  other_costs: [],
  weekly_rent: '',
  idle_days_month: '2',
  benchmark_rate: '1,00',
  depreciation_annual_pct: '10,00',
  notes: '',
}

const num = (v: unknown, min = 0, max = MAX_VALUE): number => {
  const n = typeof v === 'string' ? parseBRL(v) : typeof v === 'number' ? v : null
  return n === null || !Number.isFinite(n) ? 0 : Math.min(Math.max(n, min), max)
}
const decimal = (v: unknown, max: number): number => {
  const n = typeof v === 'string' ? Number(v.replace(/\./g, '').replace(',', '.')) : NaN
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0
}

/**
 * Premissas para a prévia do cálculo enquanto o formulário é preenchido: campos vazios ou
 * incompletos valem zero (nada é gravado; o cálculo oficial roda no banco).
 */
export function previewPayload(input: Partial<SimulationInput>) {
  const costs = Array.isArray(input.other_costs) ? input.other_costs.slice(0, 20) : []
  return {
    fipe_value: num(input.fipe_value),
    purchase_price: num(input.purchase_price),
    ipva_annual: num(input.ipva_annual),
    licensing_annual: num(input.licensing_annual),
    insurance_annual: num(input.insurance_annual),
    tracker_annual: num(input.tracker_annual),
    oil_annual: num(input.oil_annual),
    suspension_annual: num(input.suspension_annual),
    tires_annual: num(input.tires_annual),
    weekly_rent: num(input.weekly_rent),
    idle_days_month: decimal(input.idle_days_month, 29.9),
    benchmark_rate: decimal(input.benchmark_rate, 10),
    depreciation_annual_pct: decimal(input.depreciation_annual_pct, 50),
    other_costs: costs
      .filter((c) => c && typeof c === 'object' && c.frequency in SIMULATION_COST_FREQUENCIES)
      .map((c) => ({
        label: String(c.label ?? '').trim().slice(0, 80) || 'Outra despesa',
        frequency: c.frequency,
        amount: num(c.amount, 0, c.frequency === 'percentual' ? 99.99 : MAX_VALUE),
      })),
  }
}
