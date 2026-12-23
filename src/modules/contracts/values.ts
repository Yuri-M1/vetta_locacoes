/**
 * Monta os valores dos campos do contrato a partir do cadastro (locação, motorista, veículo e empresa).
 * Puro: o carregamento dos dados fica em `data.ts`. Campos obrigatórios ausentes são listados em `missing`,
 * para o sistema nunca gerar um contrato com lacunas.
 */
import { formatCep, formatCnpj, formatCpf, formatDate, formatPhone, formatPlate } from '@/lib/br'
import { formatBRL } from '@/lib/br/money'
import { inteiroPorExtenso, valorPorExtenso } from '@/lib/br/extenso'
import { formatRentalNumber, recurrenceLabel } from '@/lib/rentals'
import { FUEL_TYPES, MARITAL_STATUS, PAYMENT_METHODS } from '@/lib/labels'
import { PIX_KEY_TYPES } from '@/schemas/company'
import type { Database } from '@/types/database'
import type { ContractValues } from './template'

type Tables = Database['public']['Tables']
type Enums = Database['public']['Enums']

export type ContractSource = {
  rental: Pick<Tables['rentals']['Row'],
    'number' | 'start_date' | 'expected_end_date' | 'first_due_date' | 'billing_period' | 'rent_amount' | 'fee_amount'
    | 'fee_description' | 'discount_amount' | 'deposit_amount' | 'payment_method' | 'km_limit' | 'excess_km_fee'
    | 'late_fine_percent' | 'late_interest_percent' | 'maintenance_policy' | 'fuel_policy' | 'insurance_terms'>
  driver: Pick<Tables['drivers']['Row'],
    'full_name' | 'cpf' | 'rg' | 'rg_issuer' | 'marital_status' | 'email' | 'mobile_phone' | 'whatsapp' | 'cnh_number'
    | 'cnh_category' | 'cnh_expiry_date' | 'address_street' | 'address_number' | 'address_complement' | 'address_district'
    | 'address_city' | 'address_state' | 'address_zip'>
  vehicle: Pick<Tables['vehicles']['Row'],
    'brand' | 'model' | 'version' | 'color' | 'fuel' | 'plate' | 'renavam' | 'chassis' | 'manufacture_year' | 'model_year'
    | 'has_insurance' | 'insurer' | 'insurance_policy_number'> & { vehicle_type?: { name: string } | null }
  company: Pick<Tables['company_settings']['Row'],
    'person_type' | 'legal_name' | 'cnpj' | 'cpf' | 'rg' | 'rg_issuer' | 'nationality' | 'marital_status' | 'profession' | 'phone' | 'whatsapp' | 'email' | 'address_street' | 'address_number' | 'address_complement'
    | 'address_district' | 'address_city' | 'address_state' | 'address_zip' | 'contract_jurisdiction' | 'grace_days'
    | 'pix_key' | 'pix_key_type' | 'bank_name' | 'bank_code' | 'bank_agency' | 'bank_account' | 'bank_holder_name'
    | 'legal_rep_name' | 'legal_rep_cpf'>
  /** Soma das parcelas previstas (cronograma calculado no banco); null se não foi possível calcular. */
  scheduleTotal: number | null
  /** Data de emissão 'AAAA-MM-DD' (fuso de Brasília). */
  issuedOn: string
}

export type ContractBuild =
  | { ok: true; values: ContractValues }
  | { ok: false; missing: string[] }

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** 2027-02-01 → '1º de fevereiro de 2027'. */
export function dateLongBR(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d === 1 ? '1º' : d} de ${MONTHS[m - 1]} de ${y}`
}

/** Dias corridos entre início e término, contando os dois dias. */
export function rentalDays(start: string, end: string): number {
  const ms = Date.UTC(+end.slice(0, 4), +end.slice(5, 7) - 1, +end.slice(8, 10)) - Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10))
  return Math.round(ms / 86_400_000) + 1
}

function addMonthsISO(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10)
}

/** Número por extenso concordando com substantivo feminino: uma, duas, duzentas... */
const feminino = (words: string) => words.replace(/\bum\b/g, 'uma').replace(/\bdois\b/g, 'duas').replace(/entos\b/g, 'entas')
const plural = (n: number, one: string, many: string, fem = false) =>
  `${n} (${fem ? feminino(inteiroPorExtenso(n)) : inteiroPorExtenso(n)}) ${n === 1 ? one : many}`

/**
 * Prazo do contrato por extenso: em meses quando o término cai no mesmo dia do mês (ou na véspera),
 * em semanas quando fecha semanas inteiras, senão em dias. 23/01 a 23/04 → '3 (três) meses'.
 */
export function rentalDuration(start: string, end: string): string {
  const before = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  for (let n = 1; n <= 240; n++) {
    const target = addMonthsISO(start, n)
    if (target > end && before(target) > end) break
    if (end === target || end === before(target)) return plural(n, 'mês', 'meses')
  }
  const days = rentalDays(start, end)
  for (const d of [days - 1, days]) if (d >= 7 && d % 7 === 0) return plural(d / 7, 'semana', 'semanas', true)
  return plural(days, 'dia', 'dias')
}

/** 'Comarca de São Paulo/SP' ou 'Foro da Comarca de São Paulo/SP' → 'São Paulo/SP' (o modelo já diz 'foro da comarca de'). */
export function jurisdiction(value: string): string {
  return value.trim().replace(/^(foro\s+(central\s+)?(da|de)\s+)?comarca\s+(de|da|do)\s+/i, '').replace(/\.$/, '')
}

const money = (v: number) => `${formatBRL(v)} (${valorPorExtenso(v)})`
const percent = (v: number) => `${v.toFixed(2).replace('.', ',')}%`
const intBR = (v: number) => v.toLocaleString('pt-BR')
const filled = (v: string | null | undefined): v is string => Boolean(v && v.trim())

function address(a: {
  address_street: string | null; address_number: string | null; address_complement: string | null; address_district: string | null
  address_city: string | null; address_state: string | null; address_zip: string | null
}): string {
  return [
    [a.address_street, a.address_number].filter(filled).join(', '),
    a.address_complement,
    a.address_district,
    [a.address_city, a.address_state].filter(filled).join('/'),
    a.address_zip ? `CEP ${formatCep(a.address_zip)}` : null,
  ].filter(filled).join(', ')
}

function paymentDetails(c: ContractSource['company']): string {
  if (filled(c.pix_key) && c.pix_key_type) {
    const type = PIX_KEY_TYPES[c.pix_key_type as keyof typeof PIX_KEY_TYPES] ?? 'Pix'
    const key = c.pix_key_type === 'cnpj' ? formatCnpj(c.pix_key) : c.pix_key_type === 'cpf' ? formatCpf(c.pix_key) : c.pix_key
    return `, chave Pix (${type}) ${key}`
  }
  if (filled(c.bank_account) && filled(c.bank_agency)) {
    const bank = [c.bank_name, c.bank_code ? `(${c.bank_code})` : null].filter(filled).join(' ')
    return `, conta ${c.bank_account}, agência ${c.bank_agency}${bank ? `, ${bank}` : ''}${c.bank_holder_name ? `, titular ${c.bank_holder_name}` : ''}`
  }
  return ''
}

/**
 * Qualificação da LOCADORA no preâmbulo, com o endereço.
 * PJ: 'pessoa jurídica de direito privado, inscrita no CNPJ sob o nº ..., com sede em ...'.
 * PF: 'brasileiro(a), casado(a), empresário(a), portador(a) do RG nº ... (SSP/SP), inscrito(a) no CPF
 * sob o nº ..., residente e domiciliado(a) em ...' (dados não informados são omitidos).
 */
export function lessorQualification(c: ContractSource['company']): string {
  if (c.person_type !== 'pf') {
    return `pessoa jurídica de direito privado, inscrita no CNPJ sob o nº ${formatCnpj(c.cnpj ?? '')}, com sede em ${address(c)}`
  }
  return [
    filled(c.nationality) ? c.nationality.trim() : null,
    c.marital_status ? MARITAL_STATUS[c.marital_status].toLowerCase() : null,
    filled(c.profession) ? c.profession.trim() : null,
    filled(c.rg) ? `portador(a) do RG nº ${c.rg.trim()}${filled(c.rg_issuer) ? ` (${c.rg_issuer.trim()})` : ''}` : null,
    `inscrito(a) no CPF sob o nº ${formatCpf(c.cpf ?? '')}`,
    `residente e domiciliado(a) em ${address(c)}`,
  ].filter(filled).join(', ')
}

export function buildContractValues(src: ContractSource): ContractBuild {
  const { rental: r, driver: d, vehicle: v, company: c } = src
  const missing: string[] = []
  const pf = c.person_type === 'pf'
  if (!filled(c.legal_name)) missing.push(`${pf ? 'Nome completo do locador' : 'Razão social da empresa'} (Configurações > Empresa)`)
  if (pf ? !filled(c.cpf) : !filled(c.cnpj)) missing.push(`${pf ? 'CPF do locador' : 'CNPJ da empresa'} (Configurações > Empresa)`)
  if (!filled(c.address_street) || !filled(c.address_city) || !filled(c.address_state)) missing.push('Endereço da empresa (Configurações > Empresa)')
  if (!pf && (!filled(c.legal_rep_name) || !filled(c.legal_rep_cpf))) missing.push('Representante legal da empresa, com CPF (Configurações > Empresa)')
  if (!filled(c.phone) && !filled(c.whatsapp) && !filled(c.email)) missing.push('Telefone ou e-mail da empresa (Configurações > Empresa)')
  if (!filled(d.address_street) || !filled(d.address_city) || !filled(d.address_state)) missing.push('Endereço do motorista (cadastro do motorista)')
  if (missing.length) return { ok: false, missing }

  const period = r.billing_period as Enums['billing_period']
  const periodWord = period === 'semanal' ? 'semanal' : 'mensal'
  const perPeriod = Math.max(0, Number(r.rent_amount) + Number(r.fee_amount) - Number(r.discount_amount))
  const days = rentalDays(r.start_date, r.expected_end_date)
  const recurrence = recurrenceLabel(period, r.first_due_date)
  const grace = Number(c.grace_days ?? 0)
  const city = `${c.address_city}/${c.address_state}`
  const insurance = filled(r.insurance_terms)
    ? r.insurance_terms.trim().replace(/\.$/, '')
    : v.has_insurance && filled(v.insurer)
      ? `veículo segurado pela ${v.insurer}${filled(v.insurance_policy_number) ? `, apólice nº ${v.insurance_policy_number}` : ''}`
      : 'o veículo não possui seguro contratado pela LOCADORA na data deste contrato'
  const sentence = (text: string | null | undefined, fallback: string) => {
    const t = filled(text) ? text.trim() : fallback
    return /[.!?]$/.test(t) ? t : `${t}.`
  }

  const values: ContractValues = {
    'locador.razao_social': c.legal_name!.trim(),
    'locador.qualificacao': lessorQualification(c),
    'locador.documento': pf ? `CPF ${formatCpf(c.cpf!)}` : `CNPJ ${formatCnpj(c.cnpj!)}`,
    // Pessoa física: o contrato não é gerado com modelos que usam este campo (ver service.ts).
    'locador.cpf_cnpj': pf ? formatCpf(c.cpf!) : formatCnpj(c.cnpj!),
    'locador.representante': pf ? 'o próprio locador (pessoa física)' : `${c.legal_rep_name!.trim()}, CPF ${formatCpf(c.legal_rep_cpf!)}`,
    'locador.cnpj': c.cnpj ? formatCnpj(c.cnpj) : '',
    'locador.endereco': address(c),
    'locador.contato': [c.phone ? formatPhone(c.phone) : c.whatsapp ? formatPhone(c.whatsapp) : null, c.email].filter(filled).join(', '),
    'locador.dados_pagamento': paymentDetails(c),
    'locador.foro': filled(c.contract_jurisdiction) ? jurisdiction(c.contract_jurisdiction) : city,
    'locatario.nome': d.full_name.trim(),
    'locatario.estado_civil': d.marital_status ? MARITAL_STATUS[d.marital_status].toLowerCase() : 'estado civil não informado',
    'locatario.cpf': formatCpf(d.cpf),
    'locatario.rg': filled(d.rg) ? `RG nº ${d.rg}${filled(d.rg_issuer) ? ` (${d.rg_issuer})` : ''}` : 'RG não informado',
    'locatario.cnh': `nº ${d.cnh_number}, categoria ${d.cnh_category}, válida até ${formatDate(d.cnh_expiry_date)}`,
    'locatario.endereco': address(d),
    'locatario.telefone': formatPhone(d.mobile_phone ?? d.whatsapp),
    'locatario.email': filled(d.email) ? d.email : 'não informado',
    'veiculo.tipo': v.vehicle_type?.name ? v.vehicle_type.name.charAt(0).toLocaleLowerCase('pt-BR') + v.vehicle_type.name.slice(1) : 'veículo',
    'veiculo.descricao': [v.brand, v.model, v.version].filter(filled).join(' '),
    'veiculo.ano': `${v.manufacture_year}/${v.model_year}`,
    'veiculo.cor': v.color,
    'veiculo.combustivel': FUEL_TYPES[v.fuel].toLowerCase(),
    'veiculo.placa': formatPlate(v.plate),
    'veiculo.renavam': filled(v.renavam) ? v.renavam : 'não informado',
    'veiculo.chassi': filled(v.chassis) ? v.chassis : 'não informado',
    'locacao.numero': formatRentalNumber(r.number),
    'locacao.inicio': formatDate(r.start_date),
    'locacao.termino': formatDate(r.expected_end_date),
    'locacao.prazo': `${days} (${inteiroPorExtenso(days)}) ${days === 1 ? 'dia' : 'dias'}`,
    'locacao.duracao': rentalDuration(r.start_date, r.expected_end_date),
    'locacao.valor_total': src.scheduleTotal !== null ? money(src.scheduleTotal) : 'conforme o cronograma de parcelas da locação',
    'locacao.aluguel': money(Number(r.rent_amount)),
    'locacao.periodicidade': periodWord,
    'locacao.periodicidade_plural': period === 'semanal' ? 'semanais' : 'mensais',
    'locacao.periodicidade_adverbio': period === 'semanal' ? 'semanalmente' : 'mensalmente',
    'locacao.taxas': Number(r.fee_amount) > 0
      ? `${money(Number(r.fee_amount))} por período${filled(r.fee_description) ? ` (${r.fee_description.trim()})` : ''}`
      : 'não há',
    'locacao.desconto': Number(r.discount_amount) > 0 ? `${money(Number(r.discount_amount))} por período` : 'não há',
    'locacao.valor_periodo': money(perPeriod),
    'locacao.forma_pagamento': r.payment_method ? PAYMENT_METHODS[r.payment_method] : 'meio combinado entre as partes',
    'locacao.vencimento': recurrence ? recurrence.charAt(0).toLowerCase() + recurrence.slice(1) : '—',
    'locacao.primeiro_vencimento': formatDate(r.first_due_date),
    'locacao.caucao': Number(r.deposit_amount) > 0 ? money(Number(r.deposit_amount)) : 'não exigida nesta locação',
    'locacao.valor_caucao': money(Number(r.deposit_amount)),
    'locacao.manutencao': sentence(r.maintenance_policy, 'não há condições adicionais'),
    'locacao.seguro': insurance,
    'locacao.franquia_km': r.km_limit ? `${intBR(r.km_limit)} km por período ${periodWord}` : 'sem limite de quilometragem',
    'locacao.km_excedente': r.km_limit && r.excess_km_fee ? `${formatBRL(Number(r.excess_km_fee))} por km` : 'não se aplica',
    'locacao.combustivel': sentence(r.fuel_policy, 'o veículo deve ser devolvido com o mesmo nível de combustível registrado na vistoria de entrega'),
    'locacao.multa_atraso': r.late_fine_percent ? `${percent(Number(r.late_fine_percent))} sobre o valor em atraso` : '0% (não contratada)',
    'locacao.juros_mora': r.late_interest_percent
      ? `${percent(Number(r.late_interest_percent))} ao mês, calculados proporcionalmente aos dias de atraso`
      : '0% (não contratados)',
    'locacao.tolerancia': grace > 0
      ? `com tolerância de ${grace} (${inteiroPorExtenso(grace)}) ${grace === 1 ? 'dia' : 'dias'} após o vencimento, findos os quais incidem desde o vencimento`
      : 'sem período de tolerância',
    cidade_emissao: city,
    data_emissao: dateLongBR(src.issuedOn),
  }
  return { ok: true, values }
}
