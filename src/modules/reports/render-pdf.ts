import 'server-only'
import PDFDocument from '@/lib/pdfkit'
import { formatBRL } from '@/lib/br/money'
import { formatCell } from './format'
import type { Dataset } from './types'

const NAVY = '#0A1522'
const GOLD = '#C89A58'
const MUTED = '#5B6573'

export function pdfToBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
    doc.end()
  })
}

/** Numera as páginas ("Página X de Y") e escreve o rodapé. Requer `bufferPages: true`. */
export function footer(doc: PDFKit.PDFDocument, text: string) {
  const range = doc.bufferedPageRange()
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    // Sem margem inferior durante o rodapé: senão o pdfkit cria uma página nova ao escrever abaixo dela.
    const margin = doc.page.margins.bottom
    doc.page.margins.bottom = 0
    const y = doc.page.height - margin + 12
    const w = doc.page.width - doc.page.margins.left - doc.page.margins.right
    doc.font('Helvetica').fontSize(7).fillColor(MUTED)
    doc.text(text, doc.page.margins.left, y, { width: w, align: 'left', lineBreak: false })
    doc.text(`Página ${i + 1} de ${range.count}`, doc.page.margins.left, y, { width: w, align: 'right', lineBreak: false })
    doc.page.margins.bottom = margin
  }
}

/** Relatório tabular em A4 paisagem, com cabeçalho repetido a cada página e totais. */
export async function renderPdf(ds: Dataset, meta: { company: string; generatedAt: string; generatedBy: string }): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margins: { top: 36, bottom: 40, left: 32, right: 32 }, bufferPages: true, info: { Title: ds.title, Author: meta.company } })
  const left = doc.page.margins.left
  const width = doc.page.width - left - doc.page.margins.right
  const bottom = () => doc.page.height - doc.page.margins.bottom

  // Cabeçalho do documento
  doc.font('Helvetica-Bold').fontSize(9).fillColor(GOLD).text(meta.company.toUpperCase(), left, doc.page.margins.top, { characterSpacing: 1.5 })
  doc.moveDown(0.2)
  doc.font('Helvetica-Bold').fontSize(15).fillColor(NAVY).text(ds.title)
  doc.moveDown(0.3)
  doc.font('Helvetica').fontSize(8.5).fillColor(MUTED)
  for (const n of ds.notes) doc.text(n, { width })
  if (ds.truncated) doc.fillColor('#B00020').text('Atenção: resultado limitado às primeiras 5.000 linhas. Refine os filtros.')
  doc.moveDown(0.6)

  // Larguras proporcionais
  const weights = ds.columns.map((c) => c.width ?? (c.type === 'money' ? 1.1 : c.type === 'date' || c.type === 'int' ? 0.8 : 1))
  const sum = weights.reduce((a, b) => a + b, 0)
  const widths = weights.map((w) => (w / sum) * width)
  const pad = 3
  const fontSize = ds.columns.length > 10 ? 6.8 : 7.6

  const rowHeight = (texts: string[], bold = false) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize)
    return Math.max(...texts.map((t, i) => doc.heightOfString(t || ' ', { width: widths[i] - pad * 2 }))) + pad * 2
  }
  const drawRow = (texts: string[], y: number, h: number, opts: { bold?: boolean; fill?: string; color?: string } = {}) => {
    if (opts.fill) doc.rect(left, y, width, h).fill(opts.fill)
    let x = left
    doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize).fillColor(opts.color ?? NAVY)
    texts.forEach((t, i) => {
      const c = ds.columns[i]
      const align = c.type === 'money' || c.type === 'int' || c.type === 'percent' ? 'right' : 'left'
      doc.text(t, x + pad, y + pad, { width: widths[i] - pad * 2, align })
      x += widths[i]
    })
  }
  const headerTexts = ds.columns.map((c) => c.label)
  const drawHeader = (y: number) => {
    const h = rowHeight(headerTexts, true)
    drawRow(headerTexts, y, h, { bold: true, fill: NAVY, color: '#FFFFFF' })
    doc.rect(left, y + h - 1.2, width, 1.2).fill(GOLD)
    return y + h
  }

  let y = drawHeader(doc.y)
  if (!ds.rows.length) {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Nenhum registro para os filtros selecionados.', left, y + 8)
  }
  ds.rows.forEach((row, idx) => {
    const texts = ds.columns.map((c) => formatCell(c, row[c.key]))
    const h = rowHeight(texts)
    if (y + h > bottom()) {
      doc.addPage()
      y = drawHeader(doc.page.margins.top)
    }
    drawRow(texts, y, h, { fill: idx % 2 ? '#F3F5F8' : undefined })
    y += h
  })
  if (ds.totals) {
    const texts = ds.columns.map((c, i) => (i === 0 ? 'Total' : c.key in ds.totals! ? formatBRL(ds.totals![c.key]) : ''))
    const h = rowHeight(texts, true)
    if (y + h > bottom()) {
      doc.addPage()
      y = drawHeader(doc.page.margins.top)
    }
    doc.rect(left, y, width, 0.8).fill(NAVY)
    drawRow(texts, y, h, { bold: true })
  }

  footer(doc, `${meta.company} · ${ds.title} · gerado em ${meta.generatedAt} por ${meta.generatedBy}`)
  return pdfToBuffer(doc)
}
