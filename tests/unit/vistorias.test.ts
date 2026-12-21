import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ACCESSORIES, CHECKLIST_ITEMS, PHOTO_KINDS, REQUIRED_PHOTOS, compareInspections, damagedItems, formatInspectionNumber, fuelLabel,
} from '@/modules/inspections/config'
import { inspectionSchema, isoToLocalDateTime, localDateTimeToISO, maxInspectionDateTime } from '@/schemas/inspections'

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261226000200_vistorias.sql'), 'utf8')

/** Lê o array literal devolvido por uma função de lista da migration. */
function sqlList(fn: string): string[] {
  const body = new RegExp(`function private\\.${fn}\\(\\)[\\s\\S]*?array\\[([\\s\\S]*?)\\]`).exec(sql)
  if (!body) throw new Error(`função ${fn} não encontrada`)
  return [...body[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
}

describe('listas da vistoria espelham o banco', () => {
  it('checklist', () => {
    expect(CHECKLIST_ITEMS.map((c) => c.key)).toEqual(sqlList('inspection_checklist_items'))
  })
  it('acessórios', () => {
    expect(ACCESSORIES.map((a) => a.key)).toEqual(sqlList('inspection_accessory_items'))
  })
  it('fotos obrigatórias', () => {
    expect([...REQUIRED_PHOTOS].sort()).toEqual(sqlList('inspection_required_photos').sort())
    expect(PHOTO_KINDS.filter((p) => p.required).map((p) => p.kind).sort()).toEqual([...REQUIRED_PHOTOS].sort())
    expect(PHOTO_KINDS.some((p) => p.kind === 'avaria' && !p.required)).toBe(true)
  })
})

describe('comparação entrega × devolução', () => {
  const delivery = {
    odometer_km: 40_000, fuel_level: 8, general_condition: 'otimo' as const,
    checklist: { lataria: { status: 'avaria' as const, note: 'Risco na porta' }, pintura: { status: 'ok' as const } },
    accessories: ['estepe', 'macaco', 'triangulo'],
  }

  it('aponta km rodados, combustível, avarias novas e acessórios faltando', () => {
    const c = compareInspections(delivery, {
      odometer_km: 41_250, fuel_level: 3, general_condition: 'bom',
      checklist: { lataria: { status: 'ok' }, pintura: { status: 'avaria', note: 'Arranhão no capô' } },
      accessories: ['estepe', 'triangulo', 'tapetes'],
    })
    expect(c.kmDriven).toBe(1_250)
    expect(c.fuelDelta).toBe(-5)
    expect(c.conditionChanged).toBe(true)
    expect(c.newDamages).toEqual([{ key: 'pintura', label: 'Pintura', note: 'Arranhão no capô' }])
    expect(c.resolvedDamages.map((d) => d.key)).toEqual(['lataria'])
    expect(c.missingAccessories.map((a) => a.key)).toEqual(['macaco'])
    expect(c.extraAccessories.map((a) => a.key)).toEqual(['tapetes'])
  })

  it('avaria que já existia na entrega não é "nova"', () => {
    const c = compareInspections(delivery, { ...delivery, odometer_km: 40_000 })
    expect(c.newDamages).toEqual([])
    expect(c.kmDriven).toBe(0)
    expect(c.conditionChanged).toBe(false)
  })

  it('sem km ou combustível, não inventa diferença', () => {
    const c = compareInspections({ ...delivery, odometer_km: null, fuel_level: null }, delivery)
    expect(c.kmDriven).toBeNull()
    expect(c.fuelDelta).toBeNull()
  })
})

describe('formatação', () => {
  it('número, combustível e avarias', () => {
    expect(formatInspectionNumber(42)).toBe('VIS-000042')
    expect(fuelLabel(8)).toBe('Cheio')
    expect(fuelLabel(0)).toBe('Reserva')
    expect(fuelLabel(null)).toBe('—')
    expect(damagedItems({ vidros: { status: 'avaria', note: 'Trinca' }, farois: { status: 'ok' } }))
      .toEqual([{ key: 'vidros', label: 'Vidros', note: 'Trinca' }])
  })
})

describe('data e hora no horário de Brasília', () => {
  it('campo datetime-local ↔ ISO', () => {
    expect(localDateTimeToISO('2026-12-20T09:30')).toBe('2026-12-20T12:30:00.000Z')
    expect(isoToLocalDateTime('2026-12-20T12:30:00.000Z')).toBe('2026-12-20T09:30')
    // Virada de dia: 23h em Brasília já é o dia seguinte em UTC.
    expect(localDateTimeToISO('2026-12-31T23:00')).toBe('2027-01-01T02:00:00.000Z')
    expect(isoToLocalDateTime('2027-01-01T02:00:00.000Z')).toBe('2026-12-31T23:00')
  })

  it('rejeita datas inválidas', () => {
    expect(localDateTimeToISO('2026-02-30T10:00')).toBeNull()
    expect(localDateTimeToISO('20/12/2026 10:00')).toBeNull()
  })

  it('limite superior = agora + 10 minutos', () => {
    expect(maxInspectionDateTime(new Date('2026-12-20T12:00:00Z'))).toBe('2026-12-20T09:10')
  })

  it('formulário recusa data no futuro', () => {
    const base = { odometer: 1000, fuel: 4, condition: 'bom', checklist: {}, accessories: [], notes: '' }
    expect(inspectionSchema.safeParse({ ...base, performedAt: '2099-01-01T10:00' }).success).toBe(false)
    expect(inspectionSchema.safeParse({ ...base, performedAt: '2026-01-10T10:00' }).success).toBe(true)
  })
})
