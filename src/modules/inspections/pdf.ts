import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import PDFDocument from 'pdfkit'
import { footer, pdfToBuffer } from '@/modules/reports/render-pdf'
import {
  ACCESSORIES, CHECKLIST_ITEMS, CONDITIONS, PHOTO_LABELS, fuelLabel, type Checklist, type InspectionComparison,
  type InspectionCondition, type InspectionKind, type InspectionStatus,
} from './config'

const NAVY = '#0A1522'
const GOLD = '#C89A58'
const MUTED = '#5B6573'
const LINE = '#D9DEE5'
const RED = '#B42318'
const GREEN = '#127A4B'

export type InspectionPdfInput = {
  number: string
  kind: InspectionKind
  status: InspectionStatus
  company: { name: string; cnpj: string | null; contact: string | null }
  performedAt: string // já formatado (Brasília)
  rental: string
  contract: string | null
  driver: { name: string; cpf: string }
  vehicle: { title: string; plate: string; color: string | null; year: number | null; renavam: string | null }
  odometer: number | null
  fuel: number | null
  condition: InspectionCondition | null
  checklist: Checklist
  accessories: string[]
  notes: string | null
  finished: string | null // "Concluída em … por …"
  canceled: string | null
  photos: { kind: string; caption: string | null; sha256: string; taken: string; image: Buffer | null }[]
  comparison: (InspectionComparison & { deliveryNumber: string; deliveryOdometer: number | null; deliveryFuel: number | null; deliveryCondition: InspectionCondition | null }) | null
  generated: string
}

let logoCache: Buffer | null = null
async function logo(): Promise<Buffer | null> {
  if (logoCache) return logoCache
  try {
    logoCache = await readFile(path.join(process.cwd(), 'public', 'brand', 'vetta-logo-documento.png'))
    return logoCache
  } catch {
    return null
  }
}

const km = (n: number | null) => (n == null ? '—' : `${new Intl.NumberFormat('pt-BR').format(n)} km`)

/** Relatório da vistoria em PDF (A4 retrato): dados, checklist, acessórios, comparação, fotos e assinaturas. */
export async function renderInspectionPdf(v: InspectionPdfInput): Promise<Buffer> {
  const title = `Vistoria de ${v.kind === 'entrega' ? 'entrega' : 'devolução'} ${v.number}`
  const doc = new PDFDocument({
    size: 'A4', margins: { top: 48, bottom: 56, left: 48, right: 48 }, bufferPages: true,
    info: { Title: title, Author: v.company.name, Subject: 'Relatório de vistoria de veículo' },
  })
  const left = doc.page.margins.left
  const width = doc.page.width - left - doc.page.margins.right
  const bottom = () => doc.page.height - doc.page.margins.bottom
  const ensure = (h: number) => { if (doc.y + h > bottom()) doc.addPage() }
  const section = (label: string) => {
    ensure(40)
    doc.moveDown(0.8)
    doc.font('Helvetica-Bold').fontSize(9).fillColor(GOLD).text(label.toUpperCase(), left, doc.y, { width, characterSpacing: 1.2 })
    doc.moveDown(0.3)
  }
  const pairRows = (rows: [string, string][]) => {
    const col = width / 2
    for (let i = 0; i < rows.length; i += 2) {
      ensure(30)
      const y = doc.y
      let h = 0
      for (const [j, row] of rows.slice(i, i + 2).entries()) {
        const x = left + j * col
        doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(row[0], x, y, { width: col - 12 })
        doc.font('Helvetica-Bold').fontSize(10).fillColor(NAVY).text(row[1] || '—', x, doc.y + 1, { width: col - 12 })
        h = Math.max(h, doc.y - y)
      }
      doc.y = y + h + 6
    }
  }

  // Cabeçalho
  const img = await logo()
  const top = doc.page.margins.top
  if (img) doc.image(img, left, top, { width: 110 })
  doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY).text(v.company.name, left + 140, top + 2, { width: width - 140, align: 'right' })
  doc.font('Helvetica').fontSize(8).fillColor(MUTED)
  if (v.company.cnpj) doc.text(`CNPJ ${v.company.cnpj}`, { width: width - 140, align: 'right' })
  if (v.company.contact) doc.text(v.company.contact, { width: width - 140, align: 'right' })
  doc.y = Math.max(doc.y, top + 36) + 8
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(1.5).strokeColor(GOLD).stroke()
  doc.moveDown(1)

  const banner = (text: string, fill: string, color: string) => {
    const y = doc.y
    doc.rect(left, y, width, 26).fillColor(fill).fill()
    doc.font('Helvetica-Bold').fontSize(9).fillColor(color).text(text, left + 8, y + 9, { width: width - 16, align: 'center' })
    doc.y = y + 36
  }
  if (v.status === 'rascunho') banner('VISTORIA EM ANDAMENTO — DOCUMENTO SEM VALIDADE ATÉ A CONCLUSÃO', '#FFF4E5', '#9A3412')
  if (v.status === 'cancelada') banner(`VISTORIA CANCELADA — ${v.canceled ?? ''}`.trim(), '#FDECEC', RED)

  doc.font('Helvetica-Bold').fontSize(15).fillColor(NAVY).text(v.kind === 'entrega' ? 'VISTORIA DE ENTREGA DO VEÍCULO' : 'VISTORIA DE DEVOLUÇÃO DO VEÍCULO', left, doc.y, { width })
  doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(`${v.number} · ${v.rental}${v.contract ? ` · ${v.contract}` : ''}`, { width })

  section('Identificação')
  pairRows([
    ['Motorista', v.driver.name],
    ['CPF', v.driver.cpf],
    ['Veículo', v.vehicle.title],
    ['Placa', v.vehicle.plate],
    ['Cor / ano-modelo', [v.vehicle.color, v.vehicle.year].filter(Boolean).join(' / ')],
    ['RENAVAM', v.vehicle.renavam ?? '—'],
  ])

  section('Registro')
  pairRows([
    ['Data e hora (Brasília)', v.performedAt],
    ['Quilometragem', km(v.odometer)],
    ['Nível de combustível', fuelLabel(v.fuel)],
    ['Condições gerais', v.condition ? CONDITIONS[v.condition] : '—'],
  ])

  section('Checklist')
  for (const item of CHECKLIST_ITEMS) {
    const entry = v.checklist[item.key]
    ensure(20)
    const y = doc.y
    doc.font('Helvetica').fontSize(9).fillColor(NAVY).text(item.label, left, y, { width: width * 0.32 })
    const status = entry ? (entry.status === 'ok' ? 'Sem avarias' : 'Com avaria') : 'Não verificado'
    doc.font('Helvetica-Bold').fillColor(entry?.status === 'avaria' ? RED : entry ? GREEN : MUTED).text(status, left + width * 0.32, y, { width: width * 0.2 })
    doc.font('Helvetica').fillColor(MUTED).text(entry?.note ?? '', left + width * 0.52, y, { width: width * 0.48 })
    doc.y = Math.max(doc.y, y + 12) + 3
    doc.moveTo(left, doc.y - 1.5).lineTo(left + width, doc.y - 1.5).lineWidth(0.4).strokeColor(LINE).stroke()
  }

  section(v.kind === 'entrega' ? 'Acessórios entregues' : 'Acessórios devolvidos')
  const accCol = width / 2
  ACCESSORIES.forEach((a, i) => {
    if (i % 2 === 0) ensure(16)
    const y = i % 2 === 0 ? doc.y : doc.y - 14
    const has = v.accessories.includes(a.key)
    doc.font('Helvetica').fontSize(9).fillColor(NAVY).text(a.label, left + (i % 2) * accCol, y, { width: accCol * 0.6 })
    doc.font('Helvetica-Bold').fillColor(has ? GREEN : MUTED).text(has ? 'Sim' : 'Não', left + (i % 2) * accCol + accCol * 0.6, y, { width: accCol * 0.3 })
    doc.y = y + 14
  })

  section('Observações')
  doc.font('Helvetica').fontSize(9.5).fillColor(NAVY).text(v.notes || 'Sem observações.', left, doc.y, { width, lineGap: 2 })

  if (v.comparison) {
    const c = v.comparison
    section(`Comparação com a vistoria de entrega (${c.deliveryNumber})`)
    pairRows([
      ['Quilometragem (entrega / devolução)', `${km(c.deliveryOdometer)} / ${km(v.odometer)}`],
      ['Quilômetros rodados', c.kmDriven == null ? '—' : km(c.kmDriven)],
      ['Combustível (entrega / devolução)', `${fuelLabel(c.deliveryFuel)} / ${fuelLabel(v.fuel)}`],
      ['Condições gerais (entrega / devolução)', `${c.deliveryCondition ? CONDITIONS[c.deliveryCondition] : '—'} / ${v.condition ? CONDITIONS[v.condition] : '—'}`],
    ])
    const list = (label: string, items: string[], color: string) => {
      ensure(20)
      doc.font('Helvetica-Bold').fontSize(9).fillColor(color).text(`${label}: `, left, doc.y, { width, continued: true })
        .font('Helvetica').fillColor(NAVY).text(items.length ? items.join('; ') : 'nenhum')
      doc.moveDown(0.2)
    }
    list('Avarias novas', c.newDamages.map((d) => (d.note ? `${d.label} (${d.note})` : d.label)), RED)
    list('Acessórios não devolvidos', c.missingAccessories.map((a) => a.label), RED)
    list('Avarias da entrega não constatadas na devolução', c.resolvedDamages.map((d) => d.label), MUTED)
  }

  // Fotos (miniaturas; os originais em alta resolução ficam no sistema, identificados pelo SHA-256)
  section(`Fotos (${v.photos.length})`)
  const gap = 12
  const cellW = (width - gap) / 2
  const imgH = cellW * 0.68
  for (let i = 0; i < v.photos.length; i += 2) {
    ensure(imgH + 40)
    const y = doc.y
    let rowH = 0
    for (const [j, p] of v.photos.slice(i, i + 2).entries()) {
      const x = left + j * (cellW + gap)
      doc.rect(x, y, cellW, imgH).fillColor('#F2F4F7').fill()
      let drawn = false
      if (p.image) {
        try {
          doc.image(p.image, x, y, { fit: [cellW, imgH], align: 'center', valign: 'center' })
          drawn = true
        } catch {
          drawn = false
        }
      }
      if (!drawn) doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Imagem indisponível no relatório', x, y + imgH / 2 - 4, { width: cellW, align: 'center' })
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(NAVY).text(PHOTO_LABELS[p.kind as keyof typeof PHOTO_LABELS] ?? p.kind, x, y + imgH + 4, { width: cellW })
      doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text([p.caption, p.taken].filter(Boolean).join(' · '), x, doc.y, { width: cellW })
      rowH = Math.max(rowH, doc.y - y)
    }
    doc.y = y + rowH + 10
  }

  section('Integridade das fotos (SHA-256 dos arquivos originais)')
  doc.font('Courier').fontSize(6.5).fillColor(MUTED)
  for (const p of v.photos) {
    ensure(10)
    doc.text(`${(PHOTO_LABELS[p.kind as keyof typeof PHOTO_LABELS] ?? p.kind).padEnd(22, ' ')} ${p.sha256}`, left, doc.y, { width })
  }

  // Assinaturas
  ensure(110)
  doc.moveDown(1.2)
  if (v.finished) doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(v.finished, left, doc.y, { width })
  doc.font('Helvetica').fontSize(9).fillColor(NAVY)
    .text('As partes declaram que conferiram o veículo, os acessórios e as fotos registradas nesta vistoria.', left, doc.y + 6, { width })
  doc.moveDown(3.5)
  const sigW = (width - 40) / 2
  const sy = doc.y
  for (const [i, [name, sub]] of [[v.company.name, 'Vistoriador / locadora'], [v.driver.name, `Motorista · CPF ${v.driver.cpf}`]].entries()) {
    const x = left + i * (sigW + 40)
    doc.moveTo(x, sy).lineTo(x + sigW, sy).lineWidth(0.7).strokeColor(NAVY).stroke()
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(NAVY).text(name, x, sy + 4, { width: sigW, align: 'center' })
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(sub, x, doc.y, { width: sigW, align: 'center' })
  }

  footer(doc, `${title} · gerado em ${v.generated}`)
  return pdfToBuffer(doc)
}
