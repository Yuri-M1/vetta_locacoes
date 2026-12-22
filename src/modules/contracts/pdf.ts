import 'server-only'
import PDFDocument from '@/lib/pdfkit'
import { pdfLogo } from '@/lib/pdf-logo'
import { footer, pdfToBuffer } from '@/modules/reports/render-pdf'
import { CONTRACT_KINDS, clauseHeading, renderClauses, type Clause, type ContractKind, type ContractValues, type TemplateLayout } from './template'

const NAVY = '#0A1522'
const GOLD = '#C89A58'
const MUTED = '#5B6573'
const LINE = '#D9DEE5'

export type ContractPdfInput = {
  /** CTR-000001 */
  number: string
  version: number
  clauses: Clause[]
  /** Tipo de contrato (título do documento). Padrão: locação. */
  kind?: ContractKind
  /** Diagramação do modelo. Padrão: clausulas. */
  layout?: TemplateLayout
  values: ContractValues
  legalReviewed: boolean
  templateVersion: number
  generatedAt: string
  /** Prévia do modelo com dados de exemplo (sem valor contratual). */
  preview?: boolean
}

/** Item de terceiro nível (1.1.1, 4.4.2...): recuado no layout em seções. */
const SUBITEM = /^\d+\.\d+\.\d+/

/**
 * Contrato de locação em PDF (A4 retrato). O termo de vistoria não acompanha o contrato:
 * é emitido e assinado na entrega do veículo.
 * - clausulas: quadro-resumo, "CLÁUSULA 1ª – TÍTULO" e assinaturas de locadora, locatário e duas testemunhas.
 * - secoes: seções com a numeração do próprio texto, assinaturas de locatário, locador e testemunha e,
 *   em anexo, a Ficha de Descrição dos Veículos Locados.
 */
export async function renderContractPdf(input: ContractPdfInput): Promise<Buffer> {
  const v = input.values
  const kind = input.kind ?? 'locacao'
  const layout = input.layout ?? 'clausulas'
  const clauses = renderClauses(input.clauses, v)
  const title = input.preview ? 'Prévia do modelo de contrato' : `Contrato ${input.number} v${input.version}`
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 56, bottom: 64, left: 60, right: 60 },
    bufferPages: true,
    info: { Title: title, Author: v['locador.razao_social'], Subject: CONTRACT_KINDS[kind].label },
  })
  const left = doc.page.margins.left
  const width = doc.page.width - left - doc.page.margins.right
  const bottom = () => doc.page.height - doc.page.margins.bottom
  const ensure = (h: number) => { if (doc.y + h > bottom()) doc.addPage() }

  const header = () => {
    const img = pdfLogo()
    const top = doc.page.margins.top
    if (img) doc.image(img, left, top, { width: 120 })
    doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY).text(v['locador.razao_social'], left + 150, top + 2, { width: width - 150, align: 'right' })
    doc.font('Helvetica').fontSize(8).fillColor(MUTED)
      .text(v['locador.documento'], { width: width - 150, align: 'right' })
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
  }

  /** Tabela de duas colunas (rótulo e valor). */
  const table = (rows: [string, string][], labelW: number) => {
    for (const [label, value] of rows) {
      doc.font('Helvetica').fontSize(9)
      const h = Math.max(doc.heightOfString(value, { width: width - labelW - 12 }), doc.font('Helvetica-Bold').fontSize(8.5).heightOfString(label, { width: labelW }), 11) + 8
      ensure(h)
      const y = doc.y
      doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.5).strokeColor(LINE).stroke()
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(MUTED).text(label, left + 4, y + 4, { width: labelW })
      doc.font('Helvetica').fontSize(9).fillColor(NAVY).text(value, left + labelW + 8, y + 4, { width: width - labelW - 12 })
      doc.y = y + h
    }
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.5).strokeColor(LINE).stroke()
  }

  const govbrNote = () => {
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(
      'Assinatura eletrônica: o LOCATÁRIO pode assinar este PDF no portal gov.br (assinador.iti.br). A validade da assinatura pode ser conferida em validar.iti.gov.br.',
      left, doc.y, { width },
    )
  }

  header()
  doc.font('Helvetica-Bold').fontSize(14).fillColor(NAVY).text(CONTRACT_KINDS[kind].pdfTitle, left, doc.y, { width, align: 'center' })
  doc.moveDown(0.3)
  doc.font('Helvetica').fontSize(9).fillColor(MUTED)
    .text(input.preview ? `Modelo v${input.templateVersion}` : `Contrato nº ${input.number} · versão ${input.version} · Locação ${v['locacao.numero']}`,
      { width, align: 'center' })
  doc.moveDown(1.2)

  if (layout === 'secoes') {
    // Seções: título (quando houver) e parágrafos com a numeração do próprio texto.
    for (const c of clauses) {
      ensure(48)
      if (c.title.trim()) {
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY).text(c.title.trim().toUpperCase(), left, doc.y, { width })
        doc.moveDown(0.35)
      }
      for (const raw of c.text.split(/\n{2,}/)) {
        const paragraph = raw.trim()
        if (!paragraph) continue
        const indent = SUBITEM.test(paragraph) ? 18 : 0
        // Linhas quebradas de propósito (qualificação das partes) ficam alinhadas à esquerda.
        const align = paragraph.includes('\n') ? 'left' : 'justify'
        doc.font('Helvetica').fontSize(9.5).fillColor(NAVY).text(paragraph, left + indent, doc.y, { width: width - indent, align, lineGap: 2 })
        doc.moveDown(0.5)
      }
      doc.moveDown(0.4)
    }

    // Local, data e assinaturas (uma abaixo da outra, como no modelo).
    ensure(260)
    doc.moveDown(0.6)
    doc.font('Helvetica').fontSize(9.5).fillColor(NAVY).text(`${v.cidade_emissao}, ${v.data_emissao}.`, left, doc.y, { width })
    const lineW = Math.min(300, width)
    const x = left + (width - lineW) / 2
    const signLine = (role: string, detail: string) => {
      doc.moveDown(2.6)
      const y = doc.y
      doc.moveTo(x, y).lineTo(x + lineW, y).lineWidth(0.7).strokeColor(NAVY).stroke()
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(NAVY).text(role, x, y + 5, { width: lineW, align: 'center' })
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(detail, x, doc.y, { width: lineW, align: 'center' })
    }
    signLine('LOCATÁRIO', `${v['locatario.nome']} · CPF ${v['locatario.cpf']}`)
    signLine('LOCADOR', `${v['locador.razao_social']} · ${v['locador.documento']}`)
    signLine('TESTEMUNHA', 'Nome:                                        CPF:')
    doc.moveDown(1.6)
    govbrNote()

    // Anexo: Ficha de Descrição dos Veículos Locados.
    doc.addPage()
    header()
    doc.font('Helvetica-Bold').fontSize(13).fillColor(NAVY).text('FICHA DE DESCRIÇÃO DOS VEÍCULOS LOCADOS', left, doc.y, { width, align: 'center' })
    doc.moveDown(0.3)
    doc.font('Helvetica').fontSize(9).fillColor(MUTED)
      .text(input.preview ? 'Anexo do contrato' : `Anexo do contrato nº ${input.number} · versão ${input.version}`, { width, align: 'center' })
    doc.moveDown(1.2)
    const vencimento = v['locacao.vencimento'].charAt(0).toUpperCase() + v['locacao.vencimento'].slice(1)
    table([
      ['VEÍCULO', `${v['veiculo.descricao']} · ${v['veiculo.ano']} · ${v['veiculo.cor']}`],
      ['PLACA', v['veiculo.placa']],
      ['RENAVAM / CHASSI', `${v['veiculo.renavam']} · ${v['veiculo.chassi']}`],
      ['VIGÊNCIA', `${v['locacao.inicio']} a ${v['locacao.termino']} · ${v['locacao.duracao']}`],
      [`VALOR ${v['locacao.periodicidade'].toUpperCase()} DO ALUGUEL`, v['locacao.valor_periodo']],
      ['FORMA DE PAGAMENTO', `${vencimento} · ${v['locacao.forma_pagamento']}`],
      ['VALOR TOTAL', v['locacao.valor_total']],
      ...(kind === 'locacao'
        ? [['FRANQUIA DE KM', v['locacao.franquia_km']], ['KM EXCEDENTE', v['locacao.km_excedente']]] as [string, string][]
        : []),
      ['CAUÇÃO', v['locacao.caucao']],
    ], 150)
    doc.moveDown(3)
    ensure(80)
    const colW = (width - 40) / 2
    const y = doc.y
    for (const [i, role, detail] of [[0, 'LOCATÁRIO', v['locatario.nome']], [1, 'LOCADOR', v['locador.razao_social']]] as const) {
      const cx = left + i * (colW + 40)
      doc.moveTo(cx, y).lineTo(cx + colW, y).lineWidth(0.7).strokeColor(NAVY).stroke()
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(NAVY).text(role, cx, y + 5, { width: colW, align: 'center' })
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(detail, cx, doc.y, { width: colW, align: 'center' })
    }
  } else {
    // Quadro-resumo
    doc.font('Helvetica-Bold').fontSize(8).fillColor(GOLD).text('QUADRO-RESUMO', left, doc.y, { characterSpacing: 1.2 })
    doc.moveDown(0.4)
    table([
      ['Locatário', `${v['locatario.nome']} · CPF ${v['locatario.cpf']}`],
      ['Veículo', `${v['veiculo.descricao']} · ${v['veiculo.ano']} · ${v['veiculo.cor']}`],
      ['Placa / RENAVAM', `${v['veiculo.placa']} · ${v['veiculo.renavam']}`],
      ['Vigência', `${v['locacao.inicio']} a ${v['locacao.termino']} (${v['locacao.prazo']})`],
      ['Valor por período', `${v['locacao.valor_periodo']} · ${v['locacao.periodicidade']}`],
      ['Vencimento', `${v['locacao.vencimento']} · primeiro em ${v['locacao.primeiro_vencimento']}`],
      ['Caução', v['locacao.caucao']],
    ], 110)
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
    sign(left, y, v['locador.razao_social'], 'LOCADORA', v['locador.documento'])
    sign(left + colW + 40, y, v['locatario.nome'], 'LOCATÁRIO', `CPF ${v['locatario.cpf']}`)
    doc.y = y + 70
    y = doc.y
    sign(left, y, 'Testemunha 1', 'Nome e CPF', '')
    sign(left + colW + 40, y, 'Testemunha 2', 'Nome e CPF', '')
    doc.y = y + 50
    govbrNote()
  }

  const legal = input.legalReviewed ? '' : ' · Minuta-modelo pendente de revisão jurídica'
  footer(doc, input.preview
    ? `Prévia do modelo v${input.templateVersion} · sem valor contratual${legal}`
    : `${input.number} v${input.version} · modelo v${input.templateVersion} · gerado em ${input.generatedAt}${legal}`)
  return pdfToBuffer(doc)
}
