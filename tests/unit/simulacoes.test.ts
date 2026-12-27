import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { clearFipeCache, FipeClient, FipeError } from '@/lib/integrations/fipe'
import { FIPE_CATEGORY_BY_KIND } from '@/lib/labels'
import { defaultHorizon, durationLabel, formatPercent, matchesAllWords, paybackLabel, splitBrandQuery, toDecimalInput, wealthMilestones, wealthNarrative, type WealthMetrics } from '@/modules/simulations/format'
import { simulationToInput } from '@/modules/simulations/form-values'
import type { Simulation } from '@/modules/simulations/types'
import { EMPTY_SIMULATION, previewPayload, simulationSchema, type SimulationInput } from '@/schemas/simulations'

const valid: SimulationInput = {
  ...EMPTY_SIMULATION,
  vehicle_type_id: '7f1d3b52-2c55-4f0e-9a43-5c1d8e2b6a10',
  vehicle_model: 'Toyota Corolla XEi',
  model_year: '2023',
  app_category: 'Uber Comfort',
  fipe_value: '110.000,00',
  purchase_price: '100.000,00',
  ipva_annual: '4.000,00',
  insurance_annual: '6.000,00',
  other_costs: [
    { label: 'Fundo de reserva', amount: '10', frequency: 'percentual' },
    { label: 'Lavagem', amount: '50,00', frequency: 'mensal' },
  ],
  weekly_rent: '1.000,00',
  idle_days_month: '2',
  benchmark_rate: '1,00',
}

describe('formulário da simulação de locação', () => {
  it('converte os valores digitados', () => {
    const r = simulationSchema.safeParse(valid)
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data).toMatchObject({
      model_year: 2023, fipe_value: 110000, purchase_price: 100000, ipva_annual: 4000, licensing_annual: 0,
      weekly_rent: 1000, idle_days_month: 2, benchmark_rate: 1, depreciation_annual_pct: 10, fipe_code: null, notes: null,
    })
    expect(r.data.other_costs).toEqual([
      { label: 'Fundo de reserva', amount: 10, frequency: 'percentual' },
      { label: 'Lavagem', amount: 50, frequency: 'mensal' },
    ])
  })

  it('exige os campos principais', () => {
    const r = simulationSchema.safeParse({ ...EMPTY_SIMULATION })
    expect(r.success).toBe(false)
    if (r.success) return
    const fields = new Set(r.error.issues.map((i) => i.path.join('.')))
    for (const f of ['vehicle_model', 'model_year', 'app_category', 'fipe_value', 'purchase_price', 'weekly_rent']) expect(fields).toContain(f)
  })

  it('aceita dias parados com vírgula e recusa 30 ou mais', () => {
    expect(simulationSchema.safeParse({ ...valid, idle_days_month: '2,5' }).data?.idle_days_month).toBe(2.5)
    expect(simulationSchema.safeParse({ ...valid, idle_days_month: '30' }).success).toBe(false)
    expect(simulationSchema.safeParse({ ...valid, benchmark_rate: '11' }).success).toBe(false)
    expect(simulationSchema.safeParse({ ...valid, depreciation_annual_pct: '12,5' }).data?.depreciation_annual_pct).toBe(12.5)
    expect(simulationSchema.safeParse({ ...valid, depreciation_annual_pct: '51' }).success).toBe(false)
    expect(simulationSchema.safeParse({ ...valid, depreciation_annual_pct: '' }).success).toBe(false)
  })

  it('valida as outras despesas', () => {
    const pct = (a: string, b: string) => simulationSchema.safeParse({ ...valid, other_costs: [
      { label: 'Fundo', amount: a, frequency: 'percentual' }, { label: 'Taxa', amount: b, frequency: 'percentual' }] })
    expect(pct('60', '39,99').success).toBe(true)
    const over = pct('60', '40')
    expect(over.success).toBe(false)
    expect(over.error?.issues[0].path).toEqual(['other_costs'])
    expect(simulationSchema.safeParse({ ...valid, other_costs: [{ label: 'Fundo', amount: '150', frequency: 'percentual' }] }).success).toBe(false)
    expect(simulationSchema.safeParse({ ...valid, other_costs: [{ label: 'Fundo', amount: '10', frequency: 'semanal' }] }).success).toBe(false)
    expect(simulationSchema.safeParse({ ...valid, other_costs: [{ label: '', amount: '10', frequency: 'mensal' }] }).success).toBe(false)
  })

  it('prévia trata campos vazios ou incompletos como zero', () => {
    const p = previewPayload({ ...EMPTY_SIMULATION, purchase_price: '50.000,00', weekly_rent: 'abc', idle_days_month: '',
      other_costs: [{ label: '', amount: '120', frequency: 'percentual' }, { label: 'Lavagem', amount: '50,00', frequency: 'mensal' }] })
    expect(p).toMatchObject({ purchase_price: 50000, weekly_rent: 0, idle_days_month: 0, benchmark_rate: 1, depreciation_annual_pct: 10, ipva_annual: 0 })
    expect(p.other_costs).toEqual([
      { label: 'Outra despesa', frequency: 'percentual', amount: 99.99 },
      { label: 'Lavagem', frequency: 'mensal', amount: 50 },
    ])
  })

  it('preenche o formulário a partir de uma simulação salva', () => {
    const saved = {
      id: 'x', number: 3, vehicle_model: 'Onix', model_year: 2022, app_category: 'Uber X', fipe_value: 80000, fipe_code: '001-1',
      fipe_reference: 'dezembro de 2026', purchase_price: 75000, ipva_annual: 3000, licensing_annual: 150, insurance_annual: 0,
      tracker_annual: 0, oil_annual: 0, suspension_annual: 0, tires_annual: 0, other_costs: [], weekly_rent: 700, idle_days_month: 2.5,
      benchmark_rate: 1, depreciation_annual_pct: 12, notes: 'nota', created_by: null, updated_by: null, created_at: '', updated_at: '', vehicle_type_id: '7f1d3b52-2c55-4f0e-9a43-5c1d8e2b6a10', tenant_id: '00000000-0000-4000-a000-000000000001',
    } as Simulation
    const input = simulationToInput({ ...saved, costs: [{ label: 'Fundo', amount: 7.5, frequency: 'percentual' }] })
    expect(input).toMatchObject({ model_year: '2022', fipe_value: '80.000,00', idle_days_month: '2,5', benchmark_rate: '1,00', depreciation_annual_pct: '12,00', notes: 'nota' })
    expect(input.other_costs).toEqual([{ label: 'Fundo', amount: '7,5', frequency: 'percentual' }])
    expect(simulationToInput({ ...saved, costs: [] }, true).notes).toBe('')
    expect(simulationSchema.safeParse(input).success).toBe(true)
  })
})

describe('formatação dos resultados', () => {
  it('percentual e duração', () => {
    expect(formatPercent(2.4)).toBe('2,40%')
    expect(formatPercent(null)).toBe('—')
    expect(durationLabel(42)).toBe('3 anos e 6 meses')
    expect(durationLabel(12)).toBe('1 ano')
    expect(durationLabel(13)).toBe('1 ano e 1 mês')
    expect(durationLabel(8)).toBe('8 meses')
    expect(toDecimalInput(1, 2)).toBe('1,00')
    expect(toDecimalInput(2.5)).toBe('2,5')
  })

  it('payback', () => {
    expect(paybackLabel(42).value).toBe('42º mês')
    expect(paybackLabel(null).value).toBe('Sem payback')
  })

  it('busca de modelo por palavras, sem acento e em qualquer ordem', () => {
    expect(matchesAllWords('COROLLA XEi 2.0 Flex 16V Aut.', 'xei corolla')).toBe(true)
    expect(matchesAllWords('Spin Premier 1.8', 'spín')).toBe(true)
    expect(matchesAllWords('COROLLA GLi', 'corolla xei')).toBe(false)
  })

  it('reconhece a marca digitada e tira o ano da busca', () => {
    const brands = [{ code: '56', name: 'Toyota' }, { code: '59', name: 'VW - VolksWagen' }, { code: '23', name: 'GM - Chevrolet' }]
    expect(splitBrandQuery('Toyota Corolla XEi 2023', brands)).toEqual({ brand: '56', query: 'Corolla XEi' })
    expect(splitBrandQuery('VW Virtus', brands)).toEqual({ brand: '59', query: 'Virtus' })
    expect(splitBrandQuery('Onix Chevrolet', brands)).toEqual({ brand: '23', query: 'Onix' })
    expect(splitBrandQuery('Corolla 2022', brands)).toEqual({ brand: null, query: 'Corolla' })
  })
})

describe('tabela FIPE', () => {
  beforeEach(() => clearFipeCache())

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

  it('lista marcas com cache e envia o token quando configurado', async () => {
    const fetchImpl = vi.fn(async () => json([{ code: '56', name: 'Toyota' }]))
    const client = new FipeClient('tok', fetchImpl)
    expect(await client.brands()).toEqual([{ code: '56', name: 'Toyota' }])
    await client.brands()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://fipe.parallelum.com.br/api/v2/cars/brands')
    expect((init.headers as Record<string, string>)['X-Subscription-Token']).toBe('tok')
  })

  it('lê o valor, o código e o mês de referência', async () => {
    const fetchImpl = vi.fn(async () => json({ price: 'R$ 73.261,00', brand: 'VW - VolksWagen', model: 'AMAROK High.CD', modelYear: 2011,
      fuel: 'Diesel', codeFipe: '005340-6', referenceMonth: 'dezembro de 2026' }))
    const p = await new FipeClient(undefined, fetchImpl).price('59', '5940', '2011-3')
    expect(p).toEqual({ price: 73261, brand: 'VW - VolksWagen', model: 'AMAROK High.CD', modelYear: 2011, zeroKm: false, fuel: 'Diesel',
      codeFipe: '005340-6', referenceMonth: 'dezembro de 2026' })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://fipe.parallelum.com.br/api/v2/cars/brands/59/models/5940/years/2011-3')
    expect((init.headers as Record<string, string>)['X-Subscription-Token']).toBeUndefined()
  })

  it('consulta a tabela de motos ou de caminhões conforme o tipo de veículo', async () => {
    const fetchImpl = vi.fn(async () => json([{ code: '80', name: 'Honda' }]))
    await new FipeClient(undefined, fetchImpl, undefined, 'motorcycles').brands()
    await new FipeClient(undefined, fetchImpl, undefined, 'trucks').brands()
    const urls = fetchImpl.mock.calls.map((c) => (c as unknown as [string])[0])
    expect(urls).toEqual(['https://fipe.parallelum.com.br/api/v2/motorcycles/brands', 'https://fipe.parallelum.com.br/api/v2/trucks/brands'])
    expect(FIPE_CATEGORY_BY_KIND).toEqual({ carro: 'cars', utilitario: 'cars', moto: 'motorcycles', caminhao: 'trucks' })
    expect(() => new FipeClient(undefined, fetchImpl, undefined, 'bikes' as never)).toThrow(FipeError)
  })

  it('reconhece zero km', async () => {
    const fetchImpl = vi.fn(async () => json({ price: 'R$ 150.000,00', brand: 'Toyota', model: 'Corolla', modelYear: 32000, codeFipe: '1', referenceMonth: 'x' }))
    expect((await new FipeClient(undefined, fetchImpl).price('56', '1', '32000-1')).zeroKm).toBe(true)
  })

  it('recusa códigos inválidos sem chamar a internet', async () => {
    const fetchImpl = vi.fn()
    const client = new FipeClient(undefined, fetchImpl)
    await expect(client.models('../x')).rejects.toBeInstanceOf(FipeError)
    await expect(client.price('56', '1', '2022')).rejects.toBeInstanceOf(FipeError)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('explica limite diário, falha de rede e resposta sem valor', async () => {
    await expect(new FipeClient(undefined, vi.fn(async () => json({}, 429))).brands()).rejects.toThrow(/limite diário/)
    await expect(new FipeClient(undefined, vi.fn(async () => { throw new TypeError('fetch failed') })).brands()).rejects.toThrow(/Não foi possível consultar/)
    await expect(new FipeClient(undefined, vi.fn(async () => json({ price: '' }))).price('1', '2', '2020-1')).rejects.toThrow(/não informou o valor/)
  })
})

describe('patrimônio: locação × aplicação', () => {
  const money = (v: number) => `R$ ${v.toFixed(2)}`
  const base: WealthMetrics = {
    payback_months: 42, payback_vehicle_value: 69159.01, payback_rental_wealth: 170108.95, payback_benchmark_wealth: 151878.99,
    payback_wealth_diff: 18229.96, wealth_lead_month: 1, wealth_overtake_month: 114, depreciation_annual_pct: 10, benchmark_rate: 1,
  }

  it('explica o payback, o veículo que sobra e a virada da aplicação', () => {
    const lines = wealthNarrative(base, 100000, money)
    expect(lines[0]).toContain('No payback (mês 42, 3 anos e 6 meses)')
    expect(lines[0]).toContain('R$ 100000.00 investidos')
    expect(lines[0]).toContain('vale cerca de R$ 69159.01 com desvalorização de 10,00% ao ano')
    expect(lines[1]).toBe('Patrimônio da locação: R$ 170108.95. Os mesmos R$ 100000.00 aplicados a 1,00% ao mês somariam R$ 151878.99.')
    expect(lines[2]).toMatch(/^A locação fica à frente desde o 1º mês até o mês 113\. No mês 114 \(9 anos e 6 meses\), a aplicação a ultrapassa/)
  })

  it('casos sem virada e sem payback', () => {
    expect(wealthNarrative({ ...base, wealth_lead_month: 5, wealth_overtake_month: null }, 100000, money)[2])
      .toBe('A locação fica à frente a partir do mês 5 e continua assim por pelo menos 10 anos.')
    const none = wealthNarrative({ ...base, payback_months: null, payback_vehicle_value: null, payback_rental_wealth: null,
      payback_benchmark_wealth: null, payback_wealth_diff: null, wealth_lead_month: null, wealth_overtake_month: null }, 100000, money)
    expect(none[0]).toMatch(/^Sem payback/)
    expect(none[1]).toBe('A aplicação fica à frente da locação durante todos os 10 anos analisados.')
  })

  it('meses da tabela e horizonte padrão', () => {
    expect(wealthMilestones(48, 42, 114)).toEqual([12, 24, 36, 42, 48])
    expect(wealthMilestones(120, 42, 114)).toEqual([12, 24, 36, 42, 48, 60, 72, 84, 96, 108, 114, 120])
    expect(defaultHorizon(42, 114)).toBe(120)
    expect(defaultHorizon(42, null)).toBe(60)
    expect(defaultHorizon(6, null)).toBe(24)
    expect(defaultHorizon(null, null)).toBe(48)
  })
})
