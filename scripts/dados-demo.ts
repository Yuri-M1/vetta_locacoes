/**
 * DADOS DE DEMONSTRAÇÃO (opcional) — somente no banco LOCAL.
 *
 *   pnpm db:reset   # banco limpo + usuários de demonstração
 *   pnpm db:demo    # locações, parcelas, pagamentos, cauções, manutenções, despesas e contratos
 *
 * Tudo passa pelas mesmas regras do sistema: o script entra como admin@vetta.demo e usa
 * as funções do banco (ativação, recebimento, encerramento) e a geração real de contrato.
 * Todos os registros levam "(DEMO)". Recusa-se a rodar fora de localhost/127.0.0.1.
 * Não roda no `db:reset` para os testes E2E continuarem determinísticos.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { todayISO } from '@/lib/br/date'
import { lastFirstDueDate } from '@/lib/rentals'
import { generateContract, type Supa } from '@/modules/contracts/service'

type Client = SupabaseClient<Database>

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ''
const host = (() => { try { return new URL(url).hostname } catch { return '' } })()
if (!['127.0.0.1', 'localhost'].includes(host)) {
  console.error(`Recusado: dados de demonstração só podem ser criados no Supabase local (URL atual: ${host || 'não definida'}).`)
  process.exit(1)
}

const today = todayISO()
const day = (offset: number) => {
  const d = new Date(`${today}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

/** Falha com a mensagem do banco; devolve os dados (vazio vira null só em RPCs sem retorno). */
function check<T>(label: string, r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(`${label}: ${r.error.message}`)
  return r.data as NonNullable<T>
}

async function contract(supabase: Client, rentalId: string) {
  const r = await generateContract(supabase as unknown as Supa, rentalId)
  if (!r.ok) throw new Error(`Contrato: ${r.error}`)
  return r.data!.versionId
}

/** Paga as parcelas vencidas até `until` (no vencimento), exceto as `skip` últimas. */
async function payDue(supabase: Client, rentalId: string, until: string, skip = 0) {
  const list = check('parcelas', await supabase.from('receivables').select('id, due_date, balance_amount')
    .eq('rental_id', rentalId).in('status', ['em_aberto', 'parcialmente_pago']).lte('due_date', until).order('due_date'))
  const toPay = list.slice(0, Math.max(0, list.length - skip))
  for (const r of toPay) {
    check('recebimento', await supabase.rpc('receivable_pay', {
      p_receivable: r.id, p_paid_on: r.due_date, p_amount: Number(r.balance_amount), p_method: 'pix', p_notes: 'Pagamento de demonstração (DEMO)',
    }))
  }
  return list.slice(toPay.length)
}

async function main() {
  const supabase: Client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: authError } = await supabase.auth.signInWithPassword({ email: 'admin@vetta.demo', password: 'Vetta@Demo2026' })
  if (authError) throw new Error(`Entre com o usuário de demonstração (rode pnpm db:reset antes): ${authError.message}`)

  const { count } = await supabase.from('rentals').select('id', { count: 'exact', head: true })
  if (count) {
    await supabase.auth.signOut()
    throw new Error('Já existem locações neste banco. Rode `pnpm db:reset` e depois `pnpm db:demo`.')
  }

  // --- Cadastros adicionais (os do seed: 5 motoristas e 5 veículos, só 2 motoristas aptos) ---
  const address = { address_zip: '01310100', address_street: 'Rua Augusta', address_district: 'Consolação', address_city: 'São Paulo', address_state: 'SP' }
  check('motoristas', await supabase.from('drivers').insert([
    { id: 'd0000000-0000-4000-8000-000000000101', full_name: 'Paulo Henrique Dias (DEMO)', cpf: '27182818205', rg: '271828182', rg_issuer: 'SSP/SP', birth_date: '1990-04-12', marital_status: 'casado', email: 'paulo.demo@vetta.demo', mobile_phone: '+5511987650101', whatsapp: '+5511987650101', ...address, address_number: '1200', cnh_number: '10000000101', cnh_category: 'B', cnh_expiry_date: day(500), cnh_ear: true, apps: ['uber', '99'], experience_years: 5, status: 'ativo' },
    { id: 'd0000000-0000-4000-8000-000000000102', full_name: 'Luciana Ferreira Gomes (DEMO)', cpf: '16180339805', rg: '161803398', rg_issuer: 'SSP/SP', birth_date: '1994-08-03', marital_status: 'solteiro', email: 'luciana.demo@vetta.demo', mobile_phone: '+5511987650102', ...address, address_number: '850', cnh_number: '10000000102', cnh_category: 'B', cnh_expiry_date: day(800), cnh_ear: true, apps: ['99'], experience_years: 2, status: 'ativo' },
    { id: 'd0000000-0000-4000-8000-000000000103', full_name: 'Anderson Silva Prado (DEMO)', cpf: '31415926590', rg: '314159265', rg_issuer: 'SSP/SP', birth_date: '1987-12-19', marital_status: 'casado', email: 'anderson.demo@vetta.demo', mobile_phone: '+5511987650103', whatsapp: '+5511987650103', ...address, address_number: '300', cnh_number: '10000000103', cnh_category: 'B', cnh_expiry_date: day(650), cnh_ear: true, apps: ['uber'], experience_years: 8, status: 'ativo' },
  ]))
  check('veículos', await supabase.from('vehicles').insert([
    { id: 'a0000000-0000-4000-8000-000000000101', brand: 'Volkswagen', model: 'Polo', version: '1.0 TSI', manufacture_year: 2023, model_year: 2023, color: 'Azul', plate: 'DEM1A01', renavam: '27182818286', chassis: '9BWAG5BZ0PP100101', fuel: 'flex', engine: '1.0 TSI', odometer_km: 45200, licensing_due_date: day(240), ipva_due_date: day(70), has_insurance: true, insurer: 'Porto Seguro (DEMO)', insurance_policy_number: 'APL-0101', insurance_due_date: day(260), acquisition_date: day(-500), acquisition_value: 84900, acquisition_type: 'financiado', status: 'disponivel' },
    { id: 'a0000000-0000-4000-8000-000000000102', brand: 'Nissan', model: 'Versa', version: '1.6 Advance', manufacture_year: 2022, model_year: 2023, color: 'Branco', plate: 'DEM2B02', renavam: '31415926530', chassis: '94DBCAN17PB100102', fuel: 'flex', engine: '1.6', odometer_km: 58900, licensing_due_date: day(190), ipva_due_date: day(80), has_insurance: true, insurer: 'Allianz (DEMO)', insurance_policy_number: 'APL-0102', insurance_due_date: day(210), acquisition_date: day(-650), acquisition_value: 91500, acquisition_type: 'a_vista', status: 'disponivel' },
  ]))

  const terms = {
    late_fine_percent: 2, late_interest_percent: 1, payment_method: 'pix' as const,
    maintenance_policy: 'Preventivas por conta da locadora; danos por mau uso por conta do locatário. (DEMO)',
    fuel_policy: 'Devolver com o mesmo nível de combustível da entrega. (DEMO)',
    insurance_terms: 'Seguro com franquia por conta do locatário em caso de sinistro com culpa. (DEMO)',
    notes: 'Locação de demonstração (DEMO).',
  }
  const rentals = [
    { key: 'R1', driver_id: 'd0000000-0000-4000-8000-000000000001', vehicle_id: 'a0000000-0000-4000-8000-000000000001', billing_period: 'semanal' as const, rent_amount: 650, deposit_amount: 1500, start_date: day(-84), expected_end_date: day(280), km: 38500 },
    { key: 'R2', driver_id: 'd0000000-0000-4000-8000-000000000002', vehicle_id: 'a0000000-0000-4000-8000-000000000004', billing_period: 'mensal' as const, rent_amount: 2400, deposit_amount: 2000, start_date: day(-150), expected_end_date: day(215), km: 97800 },
    { key: 'R3', driver_id: 'd0000000-0000-4000-8000-000000000101', vehicle_id: 'a0000000-0000-4000-8000-000000000005', billing_period: 'semanal' as const, rent_amount: 900, deposit_amount: 2500, start_date: day(-120), expected_end_date: day(60), km: 12400, km_limit: 1500, excess_km_fee: 0.6 },
    { key: 'R4', driver_id: 'd0000000-0000-4000-8000-000000000102', vehicle_id: 'a0000000-0000-4000-8000-000000000101', billing_period: 'semanal' as const, rent_amount: 700, deposit_amount: 1000, start_date: day(-21), expected_end_date: day(160), km: 45200 },
    { key: 'R5', driver_id: 'd0000000-0000-4000-8000-000000000103', vehicle_id: 'a0000000-0000-4000-8000-000000000102', billing_period: 'mensal' as const, rent_amount: 2600, deposit_amount: 2000, start_date: day(3), expected_end_date: day(368), km: 58900 },
  ]
  const ids: Record<string, string> = {}
  for (const { key: k, km, ...r } of rentals) {
    const row = check(`locação ${k}`, await supabase.from('rentals').insert({ ...terms, ...r, first_due_date: lastFirstDueDate(r.start_date, r.billing_period) }).select('id').single())
    ids[k] = row.id
    await contract(supabase, row.id)
    if (k !== 'R5') check(`ativação ${k}`, await supabase.rpc('rental_activate', { p_id: row.id, p_odometer_start: km }))
  }

  // Contrato da R5 entregue em mãos, aguardando assinatura (nunca "assinado" sem o PDF assinado).
  const { data: r5 } = await supabase.from('contracts').select('current_version_id').eq('rental_id', ids.R5).single()
  if (r5?.current_version_id) {
    check('entrega do contrato', await supabase.rpc('contract_register_delivery', { p_version: r5.current_version_id, p_channel: 'manual', p_to: 'Entregue em mãos na loja (DEMO)' }))
  }

  // --- Recebimentos e cauções ---
  await payDue(supabase, ids.R1, today, 1) // última parcela vencida fica em atraso
  const r2Open = await payDue(supabase, ids.R2, today, 1)
  if (r2Open[0]) {
    check('pagamento parcial', await supabase.rpc('receivable_pay', { p_receivable: r2Open[0].id, p_paid_on: today, p_amount: 1000, p_method: 'pix', p_notes: 'Pagamento parcial (DEMO)' }))
  }
  await payDue(supabase, ids.R3, day(-35))
  await payDue(supabase, ids.R4, today, 2) // duas parcelas em atraso
  for (const k of ['R1', 'R2', 'R3', 'R4']) {
    const r = rentals.find((x) => x.key === k)!
    check(`caução ${k}`, await supabase.rpc('deposit_register', { p_rental: ids[k], p_kind: 'recebimento', p_amount: r.deposit_amount, p_date: r.start_date, p_method: 'pix' }))
  }

  // R3 encerrada há 35 dias com km excedente; caução devolvida com desconto de avaria.
  check('encerramento R3', await supabase.rpc('rental_close', {
    p_id: ids.R3, p_end: day(-35), p_odometer_end: 12400 + 14200, p_vehicle_status: 'disponivel', p_notes: 'Devolução de demonstração (DEMO)',
  }))
  check('desconto caução R3', await supabase.rpc('deposit_register', { p_rental: ids.R3, p_kind: 'desconto', p_amount: 350, p_date: day(-34), p_reason: 'Reparo de para-choque (DEMO)' }))
  check('devolução caução R3', await supabase.rpc('deposit_register', { p_rental: ids.R3, p_kind: 'devolucao', p_amount: 2150, p_date: day(-33), p_method: 'pix' }))

  // --- Manutenções (categorias padrão do sistema) ---
  const cats = check('categorias', await supabase.from('maintenance_categories').select('id, name'))
  const cat = (name: string) => cats.find((c) => c.name === name)?.id ?? cats[0].id
  check('manutenções', await supabase.from('maintenance_records').insert([
    { vehicle_id: 'a0000000-0000-4000-8000-000000000001', rental_id: ids.R1, category_id: cat('Troca de óleo'), kind: 'preventiva', description: 'Troca de óleo e filtro (DEMO)', service_date: day(-60), odometer_km: 42000, supplier: 'Oficina Central (DEMO)', labor_amount: 80, parts_amount: 230, payment_status: 'pago', paid_on: day(-60), payment_method: 'pix' },
    { vehicle_id: 'a0000000-0000-4000-8000-000000000001', rental_id: ids.R1, category_id: cat('Pneus'), kind: 'corretiva', description: 'Dois pneus dianteiros (DEMO)', service_date: day(-12), supplier: 'Pneus Já (DEMO)', labor_amount: 60, parts_amount: 980, payment_status: 'pendente', due_date: day(18) },
    { vehicle_id: 'a0000000-0000-4000-8000-000000000004', rental_id: ids.R2, category_id: cat('Freios'), kind: 'corretiva', description: 'Pastilhas e discos de freio (DEMO)', service_date: day(-45), supplier: 'Oficina Central (DEMO)', labor_amount: 150, parts_amount: 520, payment_status: 'pago', paid_on: day(-44), payment_method: 'pix' },
    { vehicle_id: 'a0000000-0000-4000-8000-000000000005', category_id: cat('Funilaria'), kind: 'corretiva', description: 'Reparo de para-choque após devolução (DEMO)', service_date: day(-30), supplier: 'Funilaria Boa Vista (DEMO)', labor_amount: 250, parts_amount: 100, payment_status: 'pago', paid_on: day(-28), payment_method: 'pix' },
    { vehicle_id: 'a0000000-0000-4000-8000-000000000003', category_id: cat('Suspensão'), kind: 'corretiva', description: 'Amortecedores dianteiros (DEMO)', service_date: day(-3), supplier: 'Oficina Central (DEMO)', labor_amount: 400, parts_amount: 1800, payment_status: 'pendente', due_date: day(27) },
    { vehicle_id: 'a0000000-0000-4000-8000-000000000101', rental_id: ids.R4, category_id: cat('Revisão preventiva'), kind: 'preventiva', description: 'Revisão de entrega (DEMO)', service_date: day(-22), supplier: 'Concessionária (DEMO)', labor_amount: 320, parts_amount: 410, payment_status: 'pago', paid_on: day(-22), payment_method: 'boleto' },
  ]))

  // --- Despesas operacionais ---
  check('despesas', await supabase.from('expenses').insert([
    { category: 'seguro', vehicle_id: 'a0000000-0000-4000-8000-000000000001', description: 'Parcela do seguro (DEMO)', competence_date: day(-30), amount: 310, status: 'pago', paid_on: day(-30), payment_method: 'boleto', supplier: 'Porto Seguro (DEMO)' },
    { category: 'seguro', vehicle_id: 'a0000000-0000-4000-8000-000000000004', description: 'Parcela do seguro (DEMO)', competence_date: day(-30), amount: 270, status: 'pago', paid_on: day(-30), payment_method: 'boleto', supplier: 'Bradesco Seguros (DEMO)' },
    { category: 'rastreador', description: 'Mensalidade dos rastreadores (DEMO)', competence_date: day(-15), amount: 245, status: 'pago', paid_on: day(-15), payment_method: 'pix', supplier: 'Rastreia Fácil (DEMO)' },
    { category: 'ipva', vehicle_id: 'a0000000-0000-4000-8000-000000000005', description: 'IPVA parcela 2/3 (DEMO)', competence_date: day(-70), amount: 1650, status: 'pago', paid_on: day(-70), payment_method: 'boleto' },
    { category: 'administracao', description: 'Sistema e contabilidade (DEMO)', competence_date: day(-5), amount: 690, status: 'pendente', due_date: day(10), supplier: 'Contábil SP (DEMO)' },
    { category: 'licenciamento', vehicle_id: 'a0000000-0000-4000-8000-000000000003', description: 'Licenciamento anual (DEMO)', competence_date: day(-2), amount: 160, status: 'pendente', due_date: day(5) },
  ]))

  await supabase.auth.signOut()
  console.log('Dados de demonstração criados: 5 locações (3 ativas, 1 encerrada, 1 aguardando assinatura), parcelas, pagamentos, cauções, manutenções, despesas e contratos.')
}

// exitCode (e não process.exit) evita encerrar com conexões abertas, que aborta o Node no Windows.
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exitCode = 1
})
