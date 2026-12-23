import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import {
  clauseHeading, exampleValues, formatContractNumber, placeholdersIn, renderClauses, renderText, templateHeading, unknownPlaceholders, type Clause,
} from '@/modules/contracts/template'
import { buildContractValues, dateLongBR, jurisdiction, rentalDays, rentalDuration, type ContractSource } from '@/modules/contracts/values'
import { hasDigitalSignature, isPdf } from '@/modules/contracts/pdf-inspect'
import { MetaCloudWhatsapp } from '@/lib/integrations/whatsapp/meta-cloud'
import { WhatsappError } from '@/lib/integrations/whatsapp/types'
import { templateSchema } from '@/schemas/contracts'

/** Modelo v1 exatamente como semeado na migration. */
function seededTemplate(): Clause[] {
  const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/20261224000200_contratos.sql'), 'utf8')
  const m = sql.match(/\$tpl\$([\s\S]*?)\$tpl\$/)
  if (!m) throw new Error('modelo não encontrado na migration')
  return JSON.parse(m[1]) as Clause[]
}

/** Modelos de locação e de locação + compra (texto do locador), como semeados na migration. */
function sectionTemplates(): { locacao: Clause[]; compra: Clause[] } {
  const sql = readFileSync(path.join(process.cwd(), 'supabase/migrations/20261229000100_modelos_contrato.sql'), 'utf8')
  const all = [...sql.matchAll(/\$tpl\$([\s\S]*?)\$tpl\$/g)].map((m) => JSON.parse(m[1]) as Clause[])
  if (all.length !== 2) throw new Error('modelos não encontrados na migration')
  return { locacao: all[0], compra: all[1] }
}

const source = (): ContractSource => ({
  rental: {
    number: 12, start_date: '2027-02-01', expected_end_date: '2027-02-28', first_due_date: '2027-02-08', billing_period: 'semanal',
    rent_amount: 700, fee_amount: 50, fee_description: 'rastreador', discount_amount: 0, deposit_amount: 1500, payment_method: 'pix',
    km_limit: 1500, excess_km_fee: 0.5, late_fine_percent: 2, late_interest_percent: 1, maintenance_policy: null, fuel_policy: null,
    insurance_terms: null,
  },
  driver: {
    full_name: 'João da Silva', cpf: '52998224725', rg: '123456789', rg_issuer: 'SSP/SP', marital_status: 'solteiro', email: null,
    mobile_phone: '+5511987654321', whatsapp: null, cnh_number: '01234567890', cnh_category: 'B', cnh_expiry_date: '2030-12-31',
    address_street: 'Rua das Flores', address_number: '50', address_complement: null, address_district: 'Centro',
    address_city: 'São Paulo', address_state: 'SP', address_zip: '01001000',
  },
  vehicle: {
    brand: 'Fiat', model: 'Argo', version: 'Drive 1.0', color: 'Branco', fuel: 'flex', plate: 'ABC1D23', renavam: '01234567890',
    chassis: null, manufacture_year: 2024, model_year: 2025, has_insurance: true, insurer: 'Seguradora X', insurance_policy_number: '987',
    vehicle_type: { name: 'Veículo de passeio' },
  },
  company: {
    person_type: 'pj', cpf: null, rg: null, rg_issuer: null, nationality: null, marital_status: null, profession: null,
    legal_name: 'Vetta Locações Ltda.', cnpj: '11222333000181', phone: '+551130000000', whatsapp: null, email: 'contato@vetta.com.br',
    address_street: 'Av. Paulista', address_number: '1000', address_complement: 'sala 101', address_district: 'Bela Vista',
    address_city: 'São Paulo', address_state: 'SP', address_zip: '01310100', contract_jurisdiction: null, grace_days: 3,
    pix_key: '11222333000181', pix_key_type: 'cnpj', bank_name: null, bank_code: null, bank_agency: null, bank_account: null,
    bank_holder_name: null, legal_rep_name: 'Carlos Pereira', legal_rep_cpf: '39053344705',
  },
  scheduleTotal: 3000,
  issuedOn: '2027-02-01',
})

describe('modelo de contrato', () => {
  it('substitui os campos e recusa campo sem valor', () => {
    expect(renderText('Olá, {{locatario.nome}} ({{ locatario.cpf }})', { 'locatario.nome': 'Ana', 'locatario.cpf': '1' })).toBe('Olá, Ana (1)')
    expect(() => renderText('{{locatario.nome}}', {})).toThrow(/sem valor/)
  })

  it('aponta campos desconhecidos e malformados', () => {
    expect(unknownPlaceholders([{ title: 'A', text: '{{locatario.nome}} {{locatario.nomee}} {{locatario nome}}' }]))
      .toEqual(['locatario.nomee', 'locatario nome'])
    expect(placeholdersIn('{{a.b}} e {{c}}')).toEqual(['a.b', 'c'])
  })

  it('o modelo v1 semeado tem 26 cláusulas e só usa campos conhecidos', () => {
    const clauses = seededTemplate()
    expect(clauses).toHaveLength(26)
    expect(unknownPlaceholders(clauses)).toEqual([])
    expect(templateSchema.safeParse({ name: 'Modelo v1', notes: '', clauses }).success).toBe(true)
    expect(clauses.map((c) => c.text).join(' ')).toMatch(/arts\. 565 a 578/)
  })

  it('o esquema recusa modelo com campo inexistente', () => {
    const r = templateSchema.safeParse({ name: 'Teste', notes: '', clauses: [{ title: 'Partes', text: 'Nome: {{motorista.nome}}' }] })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].message).toContain('{{motorista.nome}}')
  })

  it('formata número e título de cláusula', () => {
    expect(formatContractNumber(12)).toBe('CTR-000012')
    expect(clauseHeading(0, 'Das partes')).toBe('CLÁUSULA 1ª – DAS PARTES')
  })

  it('os valores de exemplo preenchem o modelo inteiro', () => {
    const out = renderClauses(seededTemplate(), exampleValues())
    expect(out.map((c) => c.text).join(' ')).not.toContain('{{')
  })
})

describe('valores do contrato', () => {
  it('datas por extenso e prazo', () => {
    expect(dateLongBR('2027-02-01')).toBe('1º de fevereiro de 2027')
    expect(dateLongBR('2027-12-25')).toBe('25 de dezembro de 2027')
    expect(rentalDays('2027-02-01', '2027-02-28')).toBe(28)
  })

  it('foro sem repetir "comarca de"', () => {
    expect(jurisdiction('Comarca de São Paulo/SP')).toBe('São Paulo/SP')
    expect(jurisdiction('Foro da Comarca de Campinas/SP.')).toBe('Campinas/SP')
    expect(jurisdiction('Santos/SP')).toBe('Santos/SP')
  })

  it('monta os campos com dados reais formatados', () => {
    const r = buildContractValues(source())
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const v = r.values
    expect(v['locador.cnpj']).toBe('11.222.333/0001-81')
    expect(v['locador.documento']).toBe('CNPJ 11.222.333/0001-81')
    expect(v['locador.qualificacao']).toBe(
      'pessoa jurídica de direito privado, inscrita no CNPJ sob o nº 11.222.333/0001-81, com sede em Av. Paulista, 1000, sala 101, Bela Vista, São Paulo/SP, CEP 01310-100',
    )
    expect(v['locador.dados_pagamento']).toBe(', chave Pix (CNPJ) 11.222.333/0001-81')
    expect(v['locador.foro']).toBe('São Paulo/SP')
    expect(v['locatario.cpf']).toBe('529.982.247-25')
    expect(v['locatario.rg']).toBe('RG nº 123456789 (SSP/SP)')
    expect(v['locatario.email']).toBe('não informado')
    expect(v['veiculo.descricao']).toBe('Fiat Argo Drive 1.0')
    expect(v['veiculo.tipo']).toBe('veículo de passeio')
    expect(v['veiculo.chassi']).toBe('não informado')
    expect(v['locacao.numero']).toBe('LOC-000012')
    expect(v['locacao.prazo']).toBe('28 (vinte e oito) dias')
    expect(v['locacao.aluguel']).toBe('R$ 700,00 (setecentos reais)')
    expect(v['locacao.taxas']).toBe('R$ 50,00 (cinquenta reais) por período (rastreador)')
    expect(v['locacao.valor_periodo']).toBe('R$ 750,00 (setecentos e cinquenta reais)')
    expect(v['locacao.vencimento']).toBe('toda segunda-feira')
    expect(v['locacao.caucao']).toBe('R$ 1.500,00 (mil e quinhentos reais)')
    expect(v['locacao.franquia_km']).toBe('1.500 km por período semanal')
    expect(v['locacao.multa_atraso']).toBe('2,00% sobre o valor em atraso')
    expect(v['locacao.tolerancia']).toMatch(/^com tolerância de 3 \(três\) dias/)
    expect(v['locacao.seguro']).toBe('veículo segurado pela Seguradora X, apólice nº 987')
    expect(v.data_emissao).toBe('1º de fevereiro de 2027')
  })

  it('preenche todas as cláusulas do modelo v1 sem lacunas', () => {
    const r = buildContractValues(source())
    if (!r.ok) throw new Error('falhou')
    const text = renderClauses(seededTemplate(), r.values).map((c) => c.text).join('\n')
    expect(text).not.toMatch(/\{\{|undefined|null/)
    expect(text).toContain('João da Silva')
  })

  it('locador pessoa física: CPF e qualificação pessoal', () => {
    const s = source()
    Object.assign(s.company, {
      person_type: 'pf', legal_name: 'Maria Souza', cnpj: null, cpf: '52998224725', rg: '12.345.678-9', rg_issuer: 'SSP/SP',
      nationality: 'brasileira', marital_status: 'casado', profession: 'empresária',
    })
    const r = buildContractValues(s)
    if (!r.ok) throw new Error(r.missing.join('; '))
    expect(r.values['locador.documento']).toBe('CPF 529.982.247-25')
    expect(r.values['locador.qualificacao']).toBe(
      'brasileira, casado(a), empresária, portador(a) do RG nº 12.345.678-9 (SSP/SP), inscrito(a) no CPF sob o nº 529.982.247-25, residente e domiciliado(a) em Av. Paulista, 1000, sala 101, Bela Vista, São Paulo/SP, CEP 01310-100',
    )
    const v2 = seededTemplate().map((c) => ({
      ...c, text: c.text.replace('inscrita no CNPJ sob o nº {{locador.cnpj}}, com sede em {{locador.endereco}}', '{{locador.qualificacao}}'),
    }))
    const text = renderClauses(v2, r.values).map((c) => c.text).join('\n')
    expect(text).toContain('LOCADORA: Maria Souza, brasileira, casado(a)')
    expect(text).not.toMatch(/inscrita no CNPJ|\{\{/)

    s.company.cpf = null
    const missing = buildContractValues(s)
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.missing.join(' ')).toMatch(/CPF do locador/)
  })

  it('lista o que falta em vez de gerar contrato incompleto', () => {
    const s = source()
    s.company.cnpj = null
    s.driver.address_street = null
    const r = buildContractValues(s)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.missing.join(' ')).toMatch(/CNPJ da empresa/)
    expect(r.missing.join(' ')).toMatch(/Endereço do motorista/)
  })
})

describe('modelos de locação e locação + compra', () => {
  it('prazo em meses, semanas ou dias', () => {
    expect(rentalDuration('2026-01-23', '2026-04-23')).toBe('3 (três) meses')
    expect(rentalDuration('2026-01-07', '2030-01-07')).toBe('48 (quarenta e oito) meses')
    expect(rentalDuration('2026-01-31', '2026-02-28')).toBe('1 (um) mês')
    expect(rentalDuration('2027-02-01', '2027-02-28')).toBe('1 (um) mês')
    expect(rentalDuration('2027-03-01', '2027-03-28')).toBe('4 (quatro) semanas')
    expect(rentalDuration('2027-03-01', '2027-03-08')).toBe('1 (uma) semana')
    expect(rentalDuration('2027-03-01', '2027-03-15')).toBe('2 (duas) semanas')
    expect(rentalDuration('2027-01-01', '2030-12-26')).toBe('208 (duzentas e oito) semanas')
    expect(rentalDuration('2027-02-01', '2027-02-10')).toBe('10 (dez) dias')
  })

  it('os dois modelos usam só campos conhecidos e passam no esquema em seções', () => {
    const { locacao, compra } = sectionTemplates()
    for (const clauses of [locacao, compra]) {
      expect(unknownPlaceholders(clauses)).toEqual([])
      expect(templateSchema.safeParse({ layout: 'secoes', name: 'Modelo', notes: '', clauses }).success).toBe(true)
      // O preâmbulo não tem título: só é aceito no layout em seções.
      expect(templateSchema.safeParse({ layout: 'clausulas', name: 'Modelo', notes: '', clauses }).success).toBe(false)
      expect(clauses.map((c) => c.title)).toEqual(expect.arrayContaining(['LOCADORA', 'LOCATÁRIO', 'Condições gerais', 'Condições finais']))
    }
    expect(templateHeading('secoes', 3, 'Condições gerais')).toBe('CONDIÇÕES GERAIS')
    expect(locacao.map((c) => c.text).join(' ')).not.toMatch(/Winner Digital|\[NOME DA EMPRESA\]|Cachoeirinha|R\$ ?8400/)
    expect(compra.map((c) => c.text).join(' ')).toMatch(/passa a ser de propriedade do locatário/)
  })

  it('preenche os modelos com os dados da locação', () => {
    const r = buildContractValues(source())
    if (!r.ok) throw new Error(r.missing.join('; '))
    const { locacao, compra } = sectionTemplates()
    const text = renderClauses(locacao, r.values).map((c) => `${c.title}\n${c.text}`).join('\n')
    expect(text).not.toMatch(/\{\{|undefined|null/)
    expect(text).toContain('Representante legal: Carlos Pereira, CPF 390.533.447-05')
    expect(text).toContain('CPF/CNPJ: 11.222.333/0001-81')
    expect(text).toContain('prazo estimado de 1 (um) mês, de 01/02/2027 a 28/02/2027')
    expect(text).toContain('O valor total da locação é de R$ 3.000,00 (três mil reais)')
    expect(text).toContain('pago semanalmente, toda segunda-feira, até as 21h')
    expect(text).toContain('multa equivalente ao valor da caução, de R$ 1.500,00 (mil e quinhentos reais).')
    expect(text).toContain('foro da Comarca de São Paulo/SP')
    const text2 = renderClauses(compra, r.values).map((c) => c.text).join('\n')
    expect(text2).toContain('com pagamentos semanais de R$ 750,00 (setecentos e cinquenta reais)')
    expect(text2).not.toMatch(/\{\{/)
  })

  it('pessoa jurídica precisa do representante legal; pessoa física não', () => {
    const s = source()
    s.company.legal_rep_cpf = null
    const r = buildContractValues(s)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.missing.join(' ')).toMatch(/Representante legal/)
    Object.assign(s.company, { person_type: 'pf', cnpj: null, cpf: '52998224725', legal_rep_name: null })
    const pf = buildContractValues(s)
    if (!pf.ok) throw new Error(pf.missing.join('; '))
    expect(pf.values['locador.representante']).toBe('o próprio locador (pessoa física)')
    expect(pf.values['locador.cpf_cnpj']).toBe('529.982.247-25')
  })

  it('sem cronograma calculado, o valor total remete às parcelas', () => {
    const s = source()
    s.scheduleTotal = null
    const r = buildContractValues(s)
    if (!r.ok) throw new Error('falhou')
    expect(r.values['locacao.valor_total']).toBe('conforme o cronograma de parcelas da locação')
  })
})

describe('inspeção do PDF', () => {
  const enc = (s: string) => new TextEncoder().encode(s)
  it('reconhece PDF e assinatura digital', () => {
    expect(isPdf(enc('%PDF-1.7\n...'))).toBe(true)
    expect(isPdf(enc('<html>'))).toBe(false)
    expect(hasDigitalSignature(enc('%PDF-1.7 /Type /Sig /Filter /Adobe.PPKLite /ByteRange [0 10 20 30]'))).toBe(true)
    expect(hasDigitalSignature(enc('%PDF-1.7 /SubFilter /ETSI.CAdES.detached /ByteRange [0 1 2 3]'))).toBe(true)
    expect(hasDigitalSignature(enc('%PDF-1.7 /Type /Page'))).toBe(false)
    expect(hasDigitalSignature(enc('%PDF-1.7 /ByteRange [0 1 2 3]'))).toBe(false)
  })
})

describe('WhatsApp Business Cloud API', () => {
  const config = { accessToken: 'tok', phoneNumberId: '123', apiVersion: 'v23.0', templateName: 'contrato_locacao', templateLanguage: 'pt_BR' }
  const message = { to: '+5511987654321', file: new Uint8Array([37, 80, 68, 70]), fileName: 'CTR-000012-v1.pdf', caption: 'Olá', templateParams: ['João', 'CTR-000012'] }

  it('envia a mídia e depois a mensagem por modelo com cabeçalho de documento', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'media-1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }))
    const provider = new MetaCloudWhatsapp(config, fetchMock as unknown as typeof fetch)
    await expect(provider.sendDocument(message)).resolves.toEqual({ messageId: 'wamid.1' })

    const [mediaUrl, mediaInit] = fetchMock.mock.calls[0]
    expect(mediaUrl).toBe('https://graph.facebook.com/v23.0/123/media')
    expect((mediaInit.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect((mediaInit.body as FormData).get('messaging_product')).toBe('whatsapp')

    const [msgUrl, msgInit] = fetchMock.mock.calls[1]
    expect(msgUrl).toBe('https://graph.facebook.com/v23.0/123/messages')
    const body = JSON.parse(msgInit.body as string)
    expect(body).toMatchObject({ to: '5511987654321', type: 'template', template: { name: 'contrato_locacao', language: { code: 'pt_BR' } } })
    expect(body.template.components[0].parameters[0]).toEqual({ type: 'document', document: { id: 'media-1', filename: 'CTR-000012-v1.pdf' } })
    expect(body.template.components[1].parameters).toEqual([{ type: 'text', text: 'João' }, { type: 'text', text: 'CTR-000012' }])
  })

  it('sem modelo, envia documento com legenda', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'media-1' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ messages: [{ id: 'wamid.2' }] })))
    const provider = new MetaCloudWhatsapp({ ...config, templateName: null }, fetchMock as unknown as typeof fetch)
    await provider.sendDocument(message)
    const body = JSON.parse(fetchMock.mock.calls[1][1].body as string)
    expect(body).toMatchObject({ type: 'document', document: { id: 'media-1', caption: 'Olá' } })
  })

  it('traduz erros do provedor e não confirma envio', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 190, message: 'Invalid OAuth access token' } }), { status: 401 }))
    const provider = new MetaCloudWhatsapp(config, fetchMock as unknown as typeof fetch)
    const err = await provider.sendDocument(message).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(WhatsappError)
    expect((err as WhatsappError).message).toMatch(/Token do WhatsApp inválido/)
    expect((err as WhatsappError).detail).toMatch(/190/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
