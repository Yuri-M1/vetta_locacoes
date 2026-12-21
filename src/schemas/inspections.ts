import { z } from 'zod'
import { TZDate } from '@date-fns/tz'
import { ACCESSORIES, CHECKLIST_ITEMS, CONDITIONS } from '@/modules/inspections/config'

const TIMEZONE = 'America/Sao_Paulo'
const CHECKLIST_KEYS = CHECKLIST_ITEMS.map((c) => c.key) as [string, ...string[]]
const ACCESSORY_KEYS = ACCESSORIES.map((a) => a.key) as [string, ...string[]]

/** 'AAAA-MM-DDTHH:mm' (campo datetime-local, horário de Brasília) → ISO com fuso. */
export function localDateTimeToISO(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!m) return null
  const [, y, mo, d, h, mi] = m.map(Number)
  const date = new TZDate(y, mo - 1, d, h, mi, TIMEZONE)
  if (date.getMonth() !== mo - 1 || date.getDate() !== d) return null
  return new Date(date.getTime()).toISOString()
}

/** ISO → 'AAAA-MM-DDTHH:mm' no horário de Brasília (valor inicial do campo). */
export function isoToLocalDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

/** Limite superior do campo de data: agora + 10 min (mesma tolerância do banco). */
export function maxInspectionDateTime(now: Date = new Date()): string {
  return isoToLocalDateTime(new Date(now.getTime() + 10 * 60 * 1000).toISOString())
}

const checklistEntry = z.object({
  status: z.enum(['ok', 'avaria']),
  note: z.string().trim().max(300, 'Observação do item com até 300 caracteres.').optional().transform((v) => v || undefined),
})

export const inspectionSchema = z.object({
  performedAt: z.string().transform((v, ctx) => {
    const iso = localDateTimeToISO(v)
    if (!iso) {
      ctx.addIssue({ code: 'custom', message: 'Informe data e hora válidas.' })
      return z.NEVER
    }
    if (Date.parse(iso) > Date.now() + 10 * 60 * 1000) {
      ctx.addIssue({ code: 'custom', message: 'A data e hora não podem estar no futuro.' })
      return z.NEVER
    }
    return iso
  }),
  odometer: z.coerce.number({ error: 'Informe a quilometragem.' }).int('Use números inteiros.').min(0, 'Quilometragem inválida.').max(3_000_000, 'Quilometragem inválida.').nullable(),
  fuel: z.coerce.number().int().min(0).max(8).nullable(),
  condition: z.enum(Object.keys(CONDITIONS) as [keyof typeof CONDITIONS, ...(keyof typeof CONDITIONS)[]]).nullable(),
  // partialRecord: rascunho pode ter checklist incompleto (a conclusão exige todos os itens, no banco).
  checklist: z.partialRecord(z.enum(CHECKLIST_KEYS), checklistEntry),
  accessories: z.array(z.enum(ACCESSORY_KEYS)).max(30),
  notes: z.string().trim().max(4000, 'Observações com até 4.000 caracteres.'),
})

export type InspectionInput = z.input<typeof inspectionSchema>

export const cancelInspectionSchema = z.object({
  reason: z.string().trim().min(3, 'Informe o motivo.').max(300, 'Motivo com até 300 caracteres.'),
})

export const inspectionPhotoSchema = z.object({
  inspectionId: z.uuid(),
  kind: z.enum(['frente', 'traseira', 'lateral_esquerda', 'lateral_direita', 'interior', 'painel', 'pneus', 'para_brisa', 'avaria']),
  path: z.string().max(300),
  thumbPath: z.string().max(300).nullable(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  caption: z.string().trim().max(200).nullable(),
})
