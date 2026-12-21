import 'server-only'
import ExcelJS from 'exceljs'
import type { Dataset } from './types'

const NAVY = 'FF0A1522'
const GOLD = 'FFC89A58'
const MONEY = '"R$" #,##0.00;[Red]-"R$" #,##0.00'

function toDate(iso: unknown): Date | null {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

/** Planilha .xlsx com título, filtros, cabeçalho congelado, valores numéricos reais e totais. */
export async function renderXlsx(ds: Dataset, meta: { company: string; generatedAt: string; generatedBy: string }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = meta.company
  wb.created = new Date()
  const ws = wb.addWorksheet(ds.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))
  const n = ds.columns.length

  const title = ws.addRow([`${meta.company} — ${ds.title}`])
  title.font = { bold: true, size: 14, color: { argb: NAVY } }
  ws.mergeCells(1, 1, 1, Math.max(n, 1))
  for (const note of ds.notes) {
    const r = ws.addRow([note])
    r.font = { size: 10, color: { argb: 'FF555555' } }
    ws.mergeCells(r.number, 1, r.number, Math.max(n, 1))
  }
  const gen = ws.addRow([`Gerado em ${meta.generatedAt} por ${meta.generatedBy}`])
  gen.font = { size: 9, italic: true, color: { argb: 'FF777777' } }
  ws.mergeCells(gen.number, 1, gen.number, Math.max(n, 1))
  if (ds.truncated) ws.addRow(['Atenção: resultado limitado às primeiras 5.000 linhas. Refine os filtros.']).font = { bold: true, color: { argb: 'FFB00020' } }
  ws.addRow([])

  const header = ws.addRow(ds.columns.map((c) => c.label))
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }
    cell.border = { bottom: { style: 'medium', color: { argb: GOLD } } }
    cell.alignment = { vertical: 'middle' }
  })
  const headerRow = header.number

  for (const row of ds.rows) {
    const r = ws.addRow(
      ds.columns.map((c) => {
        const v = row[c.key]
        if (v === null || v === undefined || v === '') return null
        if (c.type === 'date') return toDate(v) ?? v
        if (c.type === 'money' || c.type === 'int' || c.type === 'percent') return typeof v === 'number' ? v : Number(v)
        return v
      }),
    )
    ds.columns.forEach((c, i) => {
      const cell = r.getCell(i + 1)
      if (c.type === 'money') cell.numFmt = MONEY
      if (c.type === 'date') cell.numFmt = 'dd/mm/yyyy'
      if (c.type === 'percent') cell.numFmt = '0.00"%"'
    })
  }

  if (ds.totals) {
    const t = ws.addRow(ds.columns.map((c, i) => (i === 0 ? 'Total' : c.key in ds.totals! ? ds.totals![c.key] : null)))
    t.font = { bold: true }
    ds.columns.forEach((c, i) => {
      const cell = t.getCell(i + 1)
      if (c.type === 'money') cell.numFmt = MONEY
      cell.border = { top: { style: 'thin', color: { argb: NAVY } } }
    })
  }

  ds.columns.forEach((c, i) => {
    const base = c.type === 'money' ? 16 : c.type === 'date' ? 12 : c.type === 'int' ? 10 : 18
    ws.getColumn(i + 1).width = Math.max(base * (c.width ?? 1), c.label.length + 2)
  })
  ws.views = [{ state: 'frozen', ySplit: headerRow }]
  if (ds.rows.length) ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow, column: n } }

  return Buffer.from(await wb.xlsx.writeBuffer())
}
