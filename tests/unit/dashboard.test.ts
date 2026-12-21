import { describe, expect, it } from 'vitest'
import { chartWindow, DASHBOARD_PRESETS, monthLabel, monthsBetween, parsePeriod, presetRange } from '@/lib/periods'

describe('períodos do dashboard', () => {
  it('últimos 3 e 6 meses incluem o mês atual inteiro', () => {
    expect(presetRange('3m', '2026-12-20')).toEqual({ from: '2026-10-01', to: '2026-12-31' })
    expect(presetRange('6m', '2026-12-20')).toEqual({ from: '2026-07-01', to: '2026-12-31' })
    expect(presetRange('3m', '2027-01-05')).toEqual({ from: '2026-11-01', to: '2027-01-31' })
  })

  it('aceita só os períodos do dashboard quando restringido', () => {
    const today = '2026-12-20'
    expect(parsePeriod({ periodo: '6m' }, today, 'mes', DASHBOARD_PRESETS).preset).toBe('6m')
    // 'Últimos 30 dias' não é oferecido no dashboard: cai no padrão.
    expect(parsePeriod({ periodo: '30d' }, today, 'mes', DASHBOARD_PRESETS)).toEqual({ from: '2026-12-01', to: '2026-12-31', preset: 'mes' })
    expect(parsePeriod({ periodo: 'personalizado', de: '2026-02-10', ate: '2026-03-05' }, today, 'mes', DASHBOARD_PRESETS))
      .toEqual({ from: '2026-02-10', to: '2026-03-05', preset: 'personalizado' })
  })

  it('lista os meses entre duas datas', () => {
    expect(monthsBetween('2026-11-15', '2027-02-02')).toEqual(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01'])
    expect(monthsBetween('2026-12-01', '2026-12-31')).toEqual(['2026-12-01'])
  })

  it('rotula meses em pt-BR', () => {
    expect(monthLabel('2026-03-01')).toBe('mar/26')
    expect(monthLabel('2026-12-01', true)).toBe('dez/2026')
  })

  it('janela dos gráficos: o período, ou 6 meses quando ele é curto', () => {
    expect(chartWindow({ from: '2026-07-01', to: '2026-12-31' })).toEqual({ from: '2026-07-01', to: '2026-12-31', extended: false })
    expect(chartWindow({ from: '2026-12-01', to: '2026-12-31' })).toEqual({ from: '2026-07-01', to: '2026-12-31', extended: true })
    expect(chartWindow({ from: '2026-11-01', to: '2026-11-30' })).toEqual({ from: '2026-06-01', to: '2026-11-30', extended: true })
    expect(chartWindow({ from: '2026-10-15', to: '2026-12-10' })).toEqual({ from: '2026-10-15', to: '2026-12-10', extended: false })
  })
})
