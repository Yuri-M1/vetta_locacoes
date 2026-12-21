import 'server-only'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import PDFDocument from 'pdfkit'
import { footer, pdfToBuffer } from '@/modules/reports/render-pdf'
import { clauseHeading, renderClauses, type Clause, type ContractValues } from './template'

const NAVY = '#0A1522'
const GOLD = '#C89A58'
const MUTED = '#5B6573'
const LINE = '#D9DEE5'

export type ContractPdfInput = {
  /** CTR-000001 */
  number: string
  version: number
  clauses: Clause[]
  values: ContractValues
  legalReviewed: boolean
  templateVersion: number
  generatedAt: string
  /** Prévia do modelo com dados de exemplo (sem valor contratual). */
  preview?: boolean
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

/** Contrato de locação em PDF (A4 retrato), com quadro-resumo, cláusulas e bloco de assinaturas. */
export async function renderContractPdf(input: ContractPdfInput): Promise<Buffer> {
  const v = input.values
  const clauses = renderClauses(input.clauses, v)
  const title = input.preview ? 'Prévia do modelo de contrato' : `Contrato ${input.number} v${input.version}`
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 56, bottom: 64, left: 60, right: 60 },
    bufferPages: true,
    info: { Title: title, Author: v['locador.razao_social'], Subject: 'Contrato de locação de veículo' },
  })
  const left = doc.page.margins.left
  const width = doc.page.width - left - doc.page.margins.right
  const bottom = () => doc.page.height - doc.page.margins.bottom
  const ensure = (h: number) => { if (doc.y + h > bottom()) doc.addPage() }

  // Cabeçalho
  const img = await logo()
  const top = doc.page.margins.top
  if (img) doc.image(img, left, top, { width: 120 })
  doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY).text(v['locador.razao_social'], left + 150, top + 2, { width: width - 150, align: 'right' })
  doc.font('Helvetica').fontSize(8).fillColor(MUTED)
    .text(`CNPJ ${v['locador.cnpj']}`, { width: width - 150, align: 'right' })
    .text(v['locador.contato'], { width: width - 150, align: 'right' })
  doc.y = Math.max(doc.y, top + 40) + 10
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(1.5).strokeColor(GOLD).stroke()
  doc.moveDown(1.2)

  if (input.preview) {
    const y = doc.y
    doc.rect(left, y, width, 30).fillColor('#FFF4E5').fill()
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#9A3412')
      .text('PRÉVIA COM DADOS DE EXEMPLO — SEM VALOR CONTRATUAL', left, y + 10, { width, align: 'center' })
    doc.y = y + 42
  }

  doc.font('Helvetica-Bold').fontSize(14).fillColor(NAVY).text('CONTRATO DE LOCAÇÃO DE VEÍCULO', left, doc.y, { width, align: 'center' })
  doc.moveDown(0.3)
  doc.font('Helvetica').fontSize(9).fillColor(MUTED)
    .text(input.preview ? `Modelo v${input.templateVersion}` : `Contrato nº ${input.number} · versão ${input.version} · Locação ${v['locacao.numero']}`,
      { width, align: 'center' })
  doc.moveDown(1.2)

  // Quadro-resumo
  const summary: [string, string][] = [
    ['Locatário', `${v['locatario.nome']} · CPF ${v['locatario.cpf']}`],
    ['Veículo', `${v['veiculo.descricao']} · ${v['veiculo.ano']} · ${v['veiculo.cor']}`],
    ['Placa / RENAVAM', `${v['veiculo.placa']} · ${v['veiculo.renavam']}`],
    ['Vigência', `${v['locacao.inicio']} a ${v['locacao.termino']} (${v['locacao.prazo']})`],
    ['Valor por período', `${v['locacao.valor_periodo']} · ${v['locacao.periodicidade']}`],
    ['Vencimento', `${v['locacao.vencimento']} · primeiro em ${v['locacao.primeiro_vencimento']}`],
    ['Caução', v['locacao.caucao']],
  ]
  const labelW = 110
  doc.font('Helvetica-Bold').fontSize(8).fillColor(GOLD).text('QUADRO-RESUMO', left, doc.y, { characterSpacing: 1.2 })
  doc.moveDown(0.4)
  for (const [label, value] of summary) {
    doc.font('Helvetica').fontSize(9)
    const h = Math.max(doc.heightOfString(value, { width: width - labelW - 12 }), 11) + 8
    ensure(h)
    const y = doc.y
    doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.5).strokeColor(LINE).stroke()
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(MUTED).text(label, left + 4, y + 4, { width: labelW })
    doc.font('Helvetica').fontSize(9).fillColor(NAVY).text(value, left + labelW + 8, y + 4, { width: width - labelW - 12 })
    doc.y = y + h
  }
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.5).strokeColor(LINE).stroke()
  doc.moveDown(1.4)

  // Cláusulas
  clauses.forEach((c, i) => {
    ensure(48)
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY).text(clauseHeading(i, c.title), left, doc.y, { width })
    doc.moveDown(0.35)
    for (const paragraph of c.text.split(/\n{2,}/)) {
      doc.font('Helvetica').fontSize(9.5).fillColor(NAVY).text(paragraph.trim(), left, doc.y, { width, align: 'justify', lineGap: 2 })
      doc.moveDown(0.5)
    }
    doc.moveDown(0.4)
  })

  // Assinaturas
  ensure(250)
  doc.moveDown(1)
  doc.font('Helvetica').fontSize(9.5).fillColor(NAVY).text(`${v.cidade_emissao}, ${v.data_emissao}.`, left, doc.y, { width })
  doc.moveDown(3.2)
  const colW = (width - 40) / 2
  const sign = (x: number, y: number, name: string, role: string, doc2: string) => {
    doc.moveTo(x, y).lineTo(x + colW, y).lineWidth(0.7).strokeColor(NAVY).stroke()
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(NAVY).text(name, x, y + 5, { width: colW, align: 'center' })
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(`${role}${doc2 ? ` · ${doc2}` : ''}`, x, doc.y, { width: colW, align: 'center' })
  }
  let y = doc.y
  sign(left, y, v['locador.razao_social'], 'LOCADORA', `CNPJ ${v['locador.cnpj']}`)
  sign(left + colW + 40, y, v['locatario.nome'], 'LOCATÁRIO', `CPF ${v['locatario.cpf']}`)
  doc.y = y + 70
  y = doc.y
  sign(left, y, 'Testemunha 1', 'Nome e CPF', '')
  sign(left + colW + 40, y, 'Testemunha 2', 'Nome e CPF', '')
  doc.y = y + 50
  doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(
    'Assinatura eletrônica: o LOCATÁRIO pode assinar este PDF no portal gov.br (assinador.iti.br). A validade da assinatura pode ser conferida em validar.iti.gov.br.',
    left, doc.y, { width },
  )

  const legal = input.legalReviewed ? '' : ' · Minuta-modelo pendente de revisão jurídica'
  footer(doc, input.preview
    ? `Prévia do modelo v${input.templateVersion} · sem valor contratual${legal}`
    : `${input.number} v${input.version} · modelo v${input.templateVersion} · gerado em ${input.generatedAt}${legal}`)
  return pdfToBuffer(doc)
}
