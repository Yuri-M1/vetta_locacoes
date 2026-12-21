import 'server-only'
import PDFDocument from '@/lib/pdfkit'
import { footer, pdfToBuffer } from '@/modules/reports/render-pdf'
import type { Receipt } from './receipt'

const NAVY = '#0A1522'
const GOLD = '#C89A58'
const MUTED = '#5B6573'
const RED = '#B42318'

/** Recibo em PDF (A4 retrato). */
export async function renderReceiptPdf(r: Receipt, generated: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 56, bufferPages: true, info: { Title: `Recibo ${r.number}`, Author: r.company.name } })
  const left = doc.page.margins.left
  const width = doc.page.width - left - doc.page.margins.right

  doc.font('Helvetica-Bold').fontSize(15).fillColor(NAVY).text(r.company.name, left, 56, { width })
  doc.font('Helvetica').fontSize(9).fillColor(MUTED)
  if (r.company.tradeName) doc.text(r.company.tradeName, { width })
  if (r.company.cnpj) doc.text(`CNPJ ${r.company.cnpj}`, { width })
  if (r.company.address) doc.text(r.company.address, { width })
  if (r.company.contact) doc.text(r.company.contact, { width })
  doc.moveDown(0.6)
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(1.5).strokeColor(GOLD).stroke()
  doc.moveDown(1.2)

  const top = doc.y
  doc.font('Helvetica-Bold').fontSize(20).fillColor(NAVY).text('RECIBO', left, top)
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(`Nº ${r.number}`, left, top + 24)
  doc.font('Helvetica-Bold').fontSize(18).fillColor(NAVY).text(r.lines[r.lines.length - 1].value, left, top + 2, { width, align: 'right' })
  doc.y = top + 52

  if (r.reversed) {
    const y = doc.y
    doc.rect(left, y, width, 40).fillColor('#FDECEC').fill()
    doc.font('Helvetica-Bold').fontSize(10).fillColor(RED).text(r.reversed, left + 10, y + 8, { width: width - 20 })
    doc.y = y + 52
  }

  doc.font('Helvetica').fontSize(11.5).fillColor(NAVY).text(r.body, left, doc.y, { width, align: 'justify', lineGap: 4 })
  doc.moveDown(1.2)

  for (const [i, line] of r.lines.entries()) {
    const y = doc.y
    const last = i === r.lines.length - 1
    if (last) doc.moveTo(left, y - 2).lineTo(left + width, y - 2).lineWidth(0.5).strokeColor('#D9DEE5').stroke()
    doc.font(last ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).fillColor(last ? NAVY : MUTED).text(line.label, left, y + 2, { width: width * 0.6 })
    doc.font(last ? 'Helvetica-Bold' : 'Helvetica').fillColor(NAVY).text(line.value, left + width * 0.6, y + 2, { width: width * 0.4, align: 'right' })
    doc.y = y + 18
  }

  doc.moveDown(2)
  doc.font('Helvetica').fontSize(11).fillColor(NAVY).text(r.place, left, doc.y, { width })
  doc.moveDown(4)
  const sx = left + width / 2 - 120
  doc.moveTo(sx, doc.y).lineTo(sx + 240, doc.y).lineWidth(0.7).strokeColor(NAVY).stroke()
  doc.moveDown(0.4)
  doc.font('Helvetica-Bold').fontSize(10).text(r.company.name, left, doc.y, { width, align: 'center' })
  if (r.company.cnpj) doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(`CNPJ ${r.company.cnpj}`, { width, align: 'center' })

  doc.moveDown(2)
  doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(r.registered, left, doc.y, { width })

  footer(doc, `${r.company.name} · Recibo nº ${r.number} · Gerado em ${generated}`)
  return pdfToBuffer(doc)
}
