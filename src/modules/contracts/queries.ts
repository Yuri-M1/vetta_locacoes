import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { normalizeSearch } from '@/lib/search'
import { normalizePlate } from '@/lib/br/vehicle'
import type { Database } from '@/types/database'
import { buildContractValues } from './values'
import { changedFields, loadContractSource } from './service'
import { asLayout, type Clause, type ContractKind } from './template'

type Enums = Database['public']['Enums']
export type ContractStatus = Enums['contract_status']

const VERSION_COLUMNS = `id, version, status, generated_at, sent_at, sent_channel, sent_to, signed_on, signed_at, signature_detected,
  canceled_at, cancel_reason, superseded_at, data,
  template:contract_templates(version, kind, legal_reviewed),
  generated_by_profile:profiles!contract_versions_generated_by_fkey(full_name),
  sent_by_profile:profiles!contract_versions_sent_by_fkey(full_name),
  signed_by_profile:profiles!contract_versions_signed_registered_by_fkey(full_name),
  canceled_by_profile:profiles!contract_versions_canceled_by_fkey(full_name),
  documents:contract_documents(id, kind, sha256, size_bytes, file_name, created_at),
  messages:whatsapp_messages(id, status, to_phone, error, created_at)`

/** Contrato da locação com todas as versões, documentos e envios, mais a situação dos dados atuais. */
export async function getRentalContract(rentalId: string) {
  const supabase = await createClient()
  const { data: contract } = await supabase
    .from('contracts')
    .select(`id, number, status, current_version_id, versions:contract_versions!contract_versions_contract_id_fkey(${VERSION_COLUMNS})`)
    .eq('rental_id', rentalId)
    .maybeSingle()

  const loaded = await loadContractSource(supabase, rentalId)
  const built = loaded ? buildContractValues(loaded.source) : null
  const versions = (contract?.versions ?? []).sort((a, b) => b.version - a.version)
  const current = versions.find((v) => v.id === contract?.current_version_id) ?? null
  const stored = ((current?.data as { values?: Record<string, string> } | null)?.values) ?? {}
  const stale = current && built?.ok && ['gerado', 'enviado_whatsapp', 'aguardando_assinatura', 'assinado'].includes(current.status)
    ? changedFields(stored, built.values)
    : []

  return {
    contract: contract ? { id: contract.id, number: contract.number, status: contract.status } : null,
    current,
    versions,
    missing: built && !built.ok ? built.missing : [],
    stale,
    driverPhone: loaded?.source.driver.whatsapp ?? loaded?.source.driver.mobile_phone ?? null,
    driverName: loaded?.source.driver.full_name ?? null,
  }
}

export type RentalContract = Awaited<ReturnType<typeof getRentalContract>>
export type ContractVersion = RentalContract['versions'][number]

export const CONTRACTS_PAGE_SIZE = 20

export type ContractFilter = 'pendentes' | 'assinados' | 'cancelados' | 'todos'

/** Lista de contratos (situação da versão atual), com busca por motorista, placa ou número. */
export async function listContracts({ q, filter, page }: { q?: string; filter: ContractFilter; page: number }) {
  const supabase = await createClient()
  let query = supabase
    .from('contracts')
    .select(`id, number, status, updated_at, rental_id,
      driver:drivers!inner(full_name, search_name), vehicle:vehicles!inner(brand, model, plate),
      rental:rentals(status), current:contract_versions!contracts_current_version_fkey(version, generated_at, sent_at, signed_on)`,
      { count: 'exact' })
    .not('current_version_id', 'is', null)

  const term = q?.trim()
  if (term) {
    const digits = term.replace(/\D/g, '')
    const plate = normalizePlate(term)
    if (/^((ctr|loc)-?)?\d{1,7}$/i.test(term)) query = query.eq('number', Number(digits))
    else if (/^[A-Z0-9-\s]{3,8}$/i.test(term) && /\d/.test(term) && plate.length >= 3) query = query.like('vehicle.plate', `%${plate}%`)
    else query = query.ilike('driver.search_name', `%${normalizeSearch(term)}%`)
  }
  if (filter === 'pendentes') query = query.in('status', ['gerado', 'enviado_whatsapp', 'aguardando_assinatura'])
  else if (filter === 'assinados') query = query.eq('status', 'assinado')
  else if (filter === 'cancelados') query = query.in('status', ['cancelado', 'substituido'])

  const from = (page - 1) * CONTRACTS_PAGE_SIZE
  const { data, count, error } = await query.order('updated_at', { ascending: false }).range(from, from + CONTRACTS_PAGE_SIZE - 1)
  if (error) console.error('[contratos] lista', error)
  return { rows: data ?? [], total: count ?? 0 }
}

/** Contagem por situação, para os indicadores da lista. */
export async function contractCounts() {
  const supabase = await createClient()
  const head = { count: 'exact' as const, head: true }
  const [pend, enviados, assinados] = await Promise.all([
    supabase.from('contracts').select('id', head).eq('status', 'gerado').not('current_version_id', 'is', null),
    supabase.from('contracts').select('id', head).in('status', ['enviado_whatsapp', 'aguardando_assinatura']),
    supabase.from('contracts').select('id', head).eq('status', 'assinado'),
  ])
  return { generated: pend.count ?? 0, waiting: enviados.count ?? 0, signed: assinados.count ?? 0 }
}

/** Contratos de um motorista (todas as locações). */
export async function getDriverContracts(driverId: string) {
  const supabase = await createClient()
  const { data } = await supabase
    .from('contracts')
    .select(`id, number, status, rental_id, vehicle:vehicles(brand, model, plate),
      current:contract_versions!contracts_current_version_fkey(version, generated_at, signed_on,
        documents:contract_documents(id, kind))`)
    .eq('driver_id', driverId)
    .not('current_version_id', 'is', null)
    .order('number', { ascending: false })
  return data ?? []
}

export async function listTemplates() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('contract_templates')
    .select('id, version, kind, layout, name, notes, legal_reviewed, is_current, published_at, created_at, updated_at, clauses, published_by_profile:profiles!contract_templates_published_by_fkey(full_name)')
    .order('version', { ascending: false })
  return (data ?? []).map((t) => ({ ...t, kind: t.kind as ContractKind, layout: asLayout(t.layout), clauses: t.clauses as Clause[] }))
}

export async function getTemplate(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const supabase = await createClient()
  const { data } = await supabase
    .from('contract_templates')
    .select('id, version, kind, layout, name, notes, legal_reviewed, is_current, published_at, clauses')
    .eq('id', id)
    .maybeSingle()
  return data ? { ...data, kind: data.kind as ContractKind, layout: asLayout(data.layout), clauses: data.clauses as Clause[] } : null
}
