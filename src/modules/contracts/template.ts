/**
 * Campos do modelo de contrato ({{grupo.campo}}) e renderização.
 * Módulo puro (sem servidor): usado na geração do PDF, na prévia e no editor de modelos.
 */

export type Clause = { title: string; text: string }

/** Tipos de contrato: cada um tem o seu modelo vigente (Configurações > Contratos). */
export const CONTRACT_KINDS = {
  locacao: { label: 'Contrato de locação', short: 'Locação', pdfTitle: 'CONTRATO DE LOCAÇÃO DE VEÍCULO' },
  locacao_compra: { label: 'Contrato de locação + compra', short: 'Locação + compra', pdfTitle: 'CONTRATO DE LOCAÇÃO DE VEÍCULO COM COMPRA' },
} as const
export type ContractKind = keyof typeof CONTRACT_KINDS
export const CONTRACT_KIND_KEYS = Object.keys(CONTRACT_KINDS) as [ContractKind, ...ContractKind[]]

/**
 * Diagramação do modelo. clausulas: 'CLÁUSULA 1ª – TÍTULO' com quadro-resumo.
 * secoes: títulos de seção sem numeração automática (o texto traz 1.1, 1.2...), seção sem título
 * (preâmbulo) e ficha de descrição do veículo em anexo.
 */
export type TemplateLayout = 'clausulas' | 'secoes'
export const asLayout = (v: string | null | undefined): TemplateLayout => (v === 'secoes' ? 'secoes' : 'clausulas')

type FieldDef = { label: string; example: string }

/** Campos disponíveis no modelo. Chaves fora desta lista são recusadas ao salvar o modelo. */
export const CONTRACT_FIELDS = {
  'locador.razao_social': { label: 'Razão social (ou nome completo) da locadora', example: 'Locadora Exemplo Ltda.' },
  'locador.qualificacao': {
    label: 'Qualificação da locadora com endereço (CNPJ ou CPF, conforme o cadastro)',
    example: 'pessoa jurídica de direito privado, inscrita no CNPJ sob o nº 12.345.678/0001-95, com sede em Av. Paulista, 1000, Bela Vista, São Paulo/SP, CEP 01310-100',
  },
  'locador.documento': { label: 'Documento da locadora (CNPJ ou CPF)', example: 'CNPJ 12.345.678/0001-95' },
  'locador.cpf_cnpj': { label: 'CPF ou CNPJ da locadora (só o número)', example: '12.345.678/0001-95' },
  'locador.representante': { label: 'Representante legal da locadora (nome e CPF)', example: 'Maria Souza, CPF 987.654.321-00' },
  'locador.cnpj': { label: 'CNPJ da locadora (só pessoa jurídica)', example: '12.345.678/0001-95' },
  'locador.endereco': { label: 'Endereço da locadora', example: 'Av. Paulista, 1000, sala 101, Bela Vista, São Paulo/SP, CEP 01310-100' },
  'locador.contato': { label: 'Telefone e e-mail da locadora', example: '(11) 3000-0000, contato@empresa.com.br' },
  'locador.dados_pagamento': { label: 'Dados para pagamento (começa com vírgula)', example: ', chave Pix CNPJ 12.345.678/0001-95' },
  'locador.foro': { label: 'Foro do contrato', example: 'São Paulo/SP' },
  'locatario.nome': { label: 'Nome do motorista', example: 'João da Silva' },
  'locatario.estado_civil': { label: 'Estado civil', example: 'solteiro(a)' },
  'locatario.cpf': { label: 'CPF', example: '123.456.789-09' },
  'locatario.rg': { label: 'RG (com órgão emissor)', example: 'RG nº 12.345.678-9 (SSP/SP)' },
  'locatario.cnh': { label: 'CNH (número, categoria e validade)', example: 'nº 01234567890, categoria B, válida até 31/12/2030' },
  'locatario.endereco': { label: 'Endereço do motorista', example: 'Rua das Flores, 50, Centro, São Paulo/SP, CEP 01001-000' },
  'locatario.telefone': { label: 'Telefone do motorista', example: '(11) 98888-7777' },
  'locatario.email': { label: 'E-mail do motorista', example: 'joao@email.com' },
  'veiculo.tipo': { label: 'Tipo de veículo (passeio, moto, utilitário…)', example: 'moto' },
  'veiculo.descricao': { label: 'Marca, modelo e versão', example: 'Fiat Argo Drive 1.0' },
  'veiculo.ano': { label: 'Ano de fabricação/modelo', example: '2024/2025' },
  'veiculo.cor': { label: 'Cor', example: 'Branco' },
  'veiculo.combustivel': { label: 'Combustível', example: 'flex' },
  'veiculo.placa': { label: 'Placa', example: 'ABC1D23' },
  'veiculo.renavam': { label: 'RENAVAM', example: '01234567890' },
  'veiculo.chassi': { label: 'Chassi', example: '9BWZZZ377VT004251' },
  'locacao.numero': { label: 'Número da locação', example: 'LOC-000001' },
  'locacao.inicio': { label: 'Data de início', example: '01/02/2027' },
  'locacao.termino': { label: 'Data prevista de término', example: '28/02/2027' },
  'locacao.prazo': { label: 'Prazo (em dias)', example: '28 (vinte e oito) dias' },
  'locacao.duracao': { label: 'Prazo em meses, semanas ou dias', example: '1 (um) mês' },
  'locacao.valor_total': { label: 'Valor total da locação (soma das parcelas)', example: 'R$ 2.800,00 (dois mil e oitocentos reais)' },
  'locacao.aluguel': { label: 'Valor do aluguel por período', example: 'R$ 700,00 (setecentos reais)' },
  'locacao.periodicidade': { label: 'Periodicidade (semanal/mensal)', example: 'semanal' },
  'locacao.periodicidade_plural': { label: 'Periodicidade no plural (semanais/mensais)', example: 'semanais' },
  'locacao.periodicidade_adverbio': { label: 'Periodicidade como advérbio (semanalmente/mensalmente)', example: 'semanalmente' },
  'locacao.taxas': { label: 'Taxas adicionais', example: 'não há' },
  'locacao.desconto': { label: 'Desconto por período', example: 'não há' },
  'locacao.valor_periodo': { label: 'Valor total por período', example: 'R$ 700,00 (setecentos reais)' },
  'locacao.forma_pagamento': { label: 'Forma de pagamento', example: 'Pix' },
  'locacao.vencimento': { label: 'Regra de vencimento', example: 'toda segunda-feira' },
  'locacao.primeiro_vencimento': { label: 'Primeiro vencimento', example: '01/02/2027' },
  'locacao.caucao': { label: 'Caução', example: 'R$ 1.500,00 (mil e quinhentos reais)' },
  'locacao.valor_caucao': { label: 'Valor da caução (R$ 0,00 quando não exigida)', example: 'R$ 1.500,00 (mil e quinhentos reais)' },
  'locacao.manutencao': { label: 'Condições de manutenção', example: 'Revisões a cada 10.000 km por conta da LOCADORA.' },
  'locacao.seguro': { label: 'Condições de seguro', example: 'seguro contra roubo, furto e colisão, com franquia de R$ 3.000,00' },
  'locacao.franquia_km': { label: 'Franquia de quilometragem', example: '1.500 km por período semanal' },
  'locacao.km_excedente': { label: 'Valor do km excedente', example: 'R$ 0,50 por km' },
  'locacao.combustivel': { label: 'Política de combustível', example: 'devolver com o mesmo nível registrado na vistoria de entrega.' },
  'locacao.multa_atraso': { label: 'Multa por atraso', example: '2,00% sobre o valor em atraso' },
  'locacao.juros_mora': { label: 'Juros de mora', example: '1,00% ao mês, calculados por dia de atraso' },
  'locacao.tolerancia': { label: 'Tolerância de atraso', example: 'sem período de tolerância' },
  cidade_emissao: { label: 'Cidade de emissão', example: 'São Paulo/SP' },
  data_emissao: { label: 'Data de emissão por extenso', example: '1º de fevereiro de 2027' },
} as const satisfies Record<string, FieldDef>

export type ContractField = keyof typeof CONTRACT_FIELDS
export type ContractValues = Record<ContractField, string>

const PLACEHOLDER = /\{\{\s*([a-z_]+(?:\.[a-z_]+)?)\s*\}\}/g
const PLACEHOLDER_EXACT = /^\{\{\s*[a-z_]+(?:\.[a-z_]+)?\s*\}\}$/

export function isContractField(key: string): key is ContractField {
  return Object.prototype.hasOwnProperty.call(CONTRACT_FIELDS, key)
}

/** Campos usados em um texto. */
export function placeholdersIn(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1])
}

/** Campos desconhecidos em um conjunto de cláusulas (erros de digitação no modelo). */
export function unknownPlaceholders(clauses: Clause[]): string[] {
  const unknown = new Set<string>()
  for (const c of clauses) for (const key of placeholdersIn(`${c.title}\n${c.text}`)) if (!isContractField(key)) unknown.add(key)
  // Chaves malformadas, como {{locatario nome}} ou {locatario.nome}}
  for (const c of clauses) for (const m of `${c.title}\n${c.text}`.matchAll(/\{\{([^}]*)\}\}/g)) if (!PLACEHOLDER_EXACT.test(m[0])) unknown.add(m[1].trim() || '(vazio)')
  return [...unknown]
}

/** Substitui os campos pelos valores. Campo sem valor é um erro: nunca gera contrato com lacunas silenciosas. */
export function renderText(text: string, values: Partial<Record<string, string>>): string {
  return text.replace(PLACEHOLDER, (_m, key: string) => {
    const value = values[key]
    if (value === undefined) throw new Error(`Campo do contrato sem valor: {{${key}}}`)
    return value
  })
}

export function renderClauses(clauses: Clause[], values: Partial<Record<string, string>>): Clause[] {
  return clauses.map((c) => ({ title: renderText(c.title, values), text: renderText(c.text, values) }))
}

/** Valores de exemplo, para a prévia do modelo nas configurações. */
export function exampleValues(): ContractValues {
  return Object.fromEntries(Object.entries(CONTRACT_FIELDS).map(([k, v]) => [k, v.example])) as ContractValues
}

/** Numeral ordinal das cláusulas: 1ª, 2ª... */
export function clauseHeading(index: number, title: string): string {
  return `CLÁUSULA ${index + 1}ª – ${title.toUpperCase()}`
}

/** Título exibido de uma cláusula/seção conforme a diagramação do modelo. */
export function templateHeading(layout: TemplateLayout, index: number, title: string): string {
  if (layout === 'secoes') return title.trim() ? title.trim().toUpperCase() : '(sem título)'
  return clauseHeading(index, title)
}

/** Número de exibição do contrato: CTR-000012. */
export function formatContractNumber(n: number | null | undefined): string {
  return n ? `CTR-${String(n).padStart(6, '0')}` : '—'
}
