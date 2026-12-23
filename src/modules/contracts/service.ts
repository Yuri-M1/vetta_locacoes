import 'server-only'
import { createHash, randomUUID } from 'node:crypto'
import type { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { dbError, type ActionResult } from '@/lib/actions'
import { formatDateTime, todayISO } from '@/lib/br/date'
import { renderContractPdf } from './pdf'
import { asLayout, CONTRACT_KINDS, formatContractNumber, placeholdersIn, type Clause, type ContractKind, type ContractValues } from './template'
import { buildContractValues, type ContractSource } from './values'

export type Supa = Awaited<ReturnType<typeof createClient>>

export const CONTRACTS_BUCKET = 'contracts'

export const sha256Hex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

const RENTAL_COLUMNS = `id, number, status, contract_kind, start_date, expected_end_date, first_due_date, billing_period, rent_amount, fee_amount,
  fee_description, discount_amount, deposit_amount, payment_method, km_limit, excess_km_fee, late_fine_percent,
  late_interest_percent, maintenance_policy, fuel_policy, insurance_terms,
  driver:drivers(full_name, cpf, rg, rg_issuer, marital_status, email, mobile_phone, whatsapp, cnh_number, cnh_category,
    cnh_expiry_date, address_street, address_number, address_complement, address_district, address_city, address_state, address_zip),
  vehicle:vehicles(brand, model, version, color, fuel, plate, renavam, chassis, manufacture_year, model_year, has_insurance,
    insurer, insurance_policy_number, vehicle_type:vehicle_types(name))`

const COMPANY_COLUMNS = `person_type, legal_name, cnpj, cpf, rg, rg_issuer, nationality, marital_status, profession, phone, whatsapp, email, address_street, address_number, address_complement,
  address_district, address_city, address_state, address_zip, contract_jurisdiction, grace_days, pix_key, pix_key_type,
  bank_name, bank_code, bank_agency, bank_account, bank_holder_name, legal_rep_name, legal_rep_cpf`

/** Dados atuais do cadastro para o contrato da locação (null se a locação não existir ou não for visível). */
export async function loadContractSource(supabase: Supa, rentalId: string) {
  const [{ data: rental }, { data: company }] = await Promise.all([
    supabase.from('rentals').select(RENTAL_COLUMNS).eq('id', rentalId).maybeSingle(),
    supabase.from('company_settings').select(COMPANY_COLUMNS).eq('id', 1).maybeSingle(),
  ])
  if (!rental || !rental.driver || !rental.vehicle || !company) return null
  const { driver, vehicle, ...r } = rental
  const scheduleTotal = await rentalTotal(supabase, rentalId, r)
  const source: ContractSource = { rental: r, driver, vehicle, company, scheduleTotal, issuedOn: todayISO() }
  return { source, status: r.status, number: r.number, kind: r.contract_kind as ContractKind }
}

/**
 * Valor total da locação: soma das parcelas de aluguel já geradas (locação ativada) ou, antes
 * da ativação, do cronograma previsto calculado no banco (mesma regra da ativação).
 */
async function rentalTotal(supabase: Supa, rentalId: string, r: ContractSource['rental']): Promise<number | null> {
  const round = (v: number) => Math.round(v * 100) / 100
  const { data: parcels } = await supabase.from('receivables').select('original_amount')
    .eq('rental_id', rentalId).eq('kind', 'aluguel').neq('status', 'cancelado')
  if (parcels?.length) return round(parcels.reduce((sum, p) => sum + Number(p.original_amount ?? 0), 0))
  const { data: schedule, error } = await supabase.rpc('rental_schedule_preview', {
    p_start: r.start_date,
    p_end: r.expected_end_date,
    p_first_due: r.first_due_date,
    p_period: r.billing_period,
    p_rent: Number(r.rent_amount),
    p_fee: Number(r.fee_amount),
    p_discount: Number(r.discount_amount),
  })
  if (error || !schedule) {
    if (error) console.error('[contrato] cronograma', error.message)
    return null
  }
  return round(schedule.reduce((sum, p) => sum + Number(p.total_amount), 0))
}

/** Valores do contrato que mudaram desde a geração (a data de emissão não conta). */
export function changedFields(stored: Partial<Record<string, string>>, current: ContractValues): string[] {
  return (Object.keys(current) as (keyof ContractValues)[])
    .filter((k) => k !== 'data_emissao' && stored[k] !== undefined && stored[k] !== current[k])
}

/**
 * Gera uma nova versão do contrato: monta os valores, renderiza o PDF com o modelo atual,
 * envia ao Storage com a sessão do usuário (RLS), calcula o SHA-256 e registra no banco.
 */
export async function generateContract(supabase: Supa, rentalId: string): Promise<ActionResult<{ versionId: string; version: number }>> {
  const loaded = await loadContractSource(supabase, rentalId)
  if (!loaded) return { ok: false, error: 'Locação não encontrada.' }
  if (loaded.status === 'encerrada' || loaded.status === 'cancelada') {
    return { ok: false, error: 'Locação encerrada ou cancelada não recebe novo contrato.' }
  }

  const built = buildContractValues(loaded.source)
  if (!built.ok) return { ok: false, error: `Complete os dados antes de gerar o contrato: ${built.missing.join('; ')}.` }

  const [{ data: template }, { data: contract }] = await Promise.all([
    supabase.from('contract_templates').select('id, version, kind, layout, clauses, legal_reviewed')
      .eq('is_current', true).eq('kind', loaded.kind).maybeSingle(),
    supabase.from('contracts').select('id, status, versions:contract_versions!contract_versions_contract_id_fkey(version)').eq('rental_id', rentalId).maybeSingle(),
  ])
  const kindLabel = CONTRACT_KINDS[loaded.kind].label
  if (!template) return { ok: false, error: `Nenhum modelo publicado para "${kindLabel}". Publique um modelo em Configurações > Contratos.` }
  const clauses = template.clauses as Clause[]
  if (loaded.source.company.person_type === 'pf' && clauses.some((c) => placeholdersIn(`${c.title}\n${c.text}`).includes('locador.cnpj'))) {
    return {
      ok: false,
      error: 'O locador está cadastrado como pessoa física, mas o modelo de contrato vigente usa o CNPJ da locadora. '
        + 'Em Configurações > Contratos, publique o modelo que usa a qualificação da locadora ({{locador.qualificacao}}).',
    }
  }
  if (contract?.status === 'assinado') {
    return { ok: false, error: 'O contrato desta locação já foi assinado. Cancele-o antes de gerar uma nova versão.' }
  }

  const version = Math.max(0, ...(contract?.versions ?? []).map((v) => v.version)) + 1
  const versionId = randomUUID()
  const number = formatContractNumber(loaded.number)
  let pdf: Buffer
  try {
    pdf = await renderContractPdf({
      number,
      version,
      clauses,
      kind: loaded.kind,
      layout: asLayout(template.layout),
      values: built.values,
      legalReviewed: template.legal_reviewed,
      templateVersion: template.version,
      generatedAt: formatDateTime(new Date()),
    })
  } catch (e) {
    console.error('[contrato] falha ao gerar PDF', e)
    return { ok: false, error: 'Não foi possível montar o PDF do contrato. Revise o modelo em Configurações > Contratos.' }
  }

  const bytes = new Uint8Array(pdf)
  const path = `${rentalId}/${versionId}/original.pdf`
  const { error: uploadError } = await supabase.storage.from(CONTRACTS_BUCKET).upload(path, bytes, { contentType: 'application/pdf', upsert: false })
  if (uploadError) {
    console.error('[contrato] upload', uploadError)
    return { ok: false, error: 'Não foi possível armazenar o PDF do contrato. Tente novamente.' }
  }

  const { error } = await supabase.rpc('contract_register_generated', {
    p_rental: rentalId,
    p_version_id: versionId,
    p_version: version,
    p_template: template.id,
    p_data: { values: built.values, template_version: template.version, kind: loaded.kind },
    p_path: path,
    p_sha256: sha256Hex(bytes),
    p_size: bytes.byteLength,
  })
  if (error) {
    await removeContractObjects([path])
    return dbError(error, 'Não foi possível registrar o contrato.')
  }
  return { ok: true, message: `${kindLabel} ${number} versão ${version} gerado.`, data: { versionId, version } }
}

/**
 * Remove arquivos enviados que não chegaram a ser registrados (o bucket não permite exclusão
 * pelos usuários; só o servidor limpa órfãos, nunca arquivos já vinculados a um contrato).
 */
export async function removeContractObjects(paths: string[]) {
  if (!paths.length) return
  try {
    await createAdminClient().storage.from(CONTRACTS_BUCKET).remove(paths)
  } catch (e) {
    console.error('[contrato] limpeza de arquivo órfão', e)
  }
}

/**
 * Após cadastrar ou editar uma locação ainda não iniciada: gera o contrato se não existir
 * ou se os dados usados na versão pendente mudaram. Contrato assinado ou cancelado não é tocado.
 */
export async function syncContractWithRental(supabase: Supa, rentalId: string): Promise<ActionResult<{ versionId: string; version: number }> | null> {
  const { data: contract } = await supabase
    .from('contracts')
    .select('status, current:contract_versions!contracts_current_version_fkey(data)')
    .eq('rental_id', rentalId)
    .maybeSingle()
  if (contract && !['gerado', 'enviado_whatsapp', 'aguardando_assinatura'].includes(contract.status)) return null
  if (contract) {
    const loaded = await loadContractSource(supabase, rentalId)
    const built = loaded ? buildContractValues(loaded.source) : null
    const data = contract.current?.data as { values?: Record<string, string>; kind?: string } | null
    const stored = data?.values ?? {}
    const sameKind = (data?.kind ?? 'locacao') === loaded?.kind
    if (!built?.ok || (sameKind && changedFields(stored, built.values).length === 0)) return null
  }
  return generateContract(supabase, rentalId)
}
