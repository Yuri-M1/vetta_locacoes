import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { formatDate } from '@/lib/br/date'
import { formatPlate } from '@/lib/br/vehicle'
import {
  EXPENSE_CATEGORIES, MAINTENANCE_KINDS, PAYABLE_STATUS, PAYMENT_METHODS, RECEIVABLE_KINDS, RECEIVABLE_SITUATION, RENTAL_STATUS,
  VEHICLE_STATUS,
} from '@/lib/labels'
import { periodLabel } from '@/lib/periods'
import { formatRentalNumber, receivableSituation } from '@/lib/rentals'
import { todayISO } from '@/lib/br/date'
import { getFinanceByVehicle, getFinanceSummary } from '@/modules/finance/queries'
import { getMaintenanceByCategory } from '@/modules/maintenance/records-queries'
import { CONDITIONS, INSPECTION_KINDS, INSPECTION_STATUS, damagedItems, formatInspectionNumber, fuelLabel, type Checklist } from '@/modules/inspections/config'
import { localDateTimeToISO } from '@/schemas/inspections'
import type { Database } from '@/types/database'
import { REPORT_SITUATIONS, REPORT_TYPES, sumMoney, type Column, type Dataset, type ReportFilters } from './types'

type Enums = Database['public']['Enums']
const MAX_ROWS = 5000

function totalsFor(columns: Column[], rows: Record<string, unknown>[]) {
  const totals: Record<string, number> = {}
  for (const c of columns) if (c.total) totals[c.key] = sumMoney(rows.map((r) => r[c.key] as number | null))
  return Object.keys(totals).length ? totals : null
}

/** Descrição dos filtros aplicados (cabeçalho do relatório e das exportações). */
async function describeFilters(f: ReportFilters): Promise<string[]> {
  const supabase = await createClient()
  const notes = [`Período: ${periodLabel(f.period)}`]
  if (f.vehicleId) {
    const { data } = await supabase.from('vehicles').select('plate, brand, model').eq('id', f.vehicleId).maybeSingle()
    if (data) notes.push(`Veículo: ${data.brand} ${data.model} · ${formatPlate(data.plate)}`)
  }
  if (f.driverId) {
    const { data } = await supabase.from('drivers').select('full_name').eq('id', f.driverId).maybeSingle()
    if (data) notes.push(`Motorista: ${data.full_name}`)
  }
  if (f.rentalNumber) notes.push(`Locação: ${formatRentalNumber(f.rentalNumber)}`)
  if (f.category) {
    if (f.category.startsWith('e:')) notes.push(`Categoria: ${EXPENSE_CATEGORIES[f.category.slice(2) as Enums['expense_category']] ?? '—'}`)
    else {
      const { data } = await supabase.from('maintenance_categories').select('name').eq('id', f.category.slice(2)).maybeSingle()
      if (data) notes.push(`Categoria: ${data.name}`)
    }
  }
  if (f.situation) notes.push(`Situação: ${REPORT_SITUATIONS[f.type]?.find((s) => s.value === f.situation)?.label ?? f.situation}`)
  return notes
}

async function rentalIdFor(number?: number): Promise<string | null | undefined> {
  if (!number) return undefined
  const supabase = await createClient()
  const { data } = await supabase.from('rentals').select('id').eq('number', number).maybeSingle()
  return data?.id ?? null
}

export async function buildReport(f: ReportFilters): Promise<Dataset> {
  const title = REPORT_TYPES[f.type].label
  const notes = await describeFilters(f)
  const rentalId = await rentalIdFor(f.rentalNumber)
  if (rentalId === null) {
    return { title, columns: [{ key: 'msg', label: 'Aviso', type: 'text' }], rows: [{ msg: 'Locação não encontrada.' }], totals: null, notes, truncated: false }
  }
  const supabase = await createClient()
  const today = todayISO()
  const { from, to } = f.period

  switch (f.type) {
    case 'resumo': {
      const s = await getFinanceSummary(f.period, { vehicleId: f.vehicleId, driverId: f.driverId, rentalId: rentalId ?? undefined })
      const columns: Column[] = [
        { key: 'item', label: 'Indicador', type: 'text', width: 3 },
        { key: 'competence', label: 'Competência', type: 'money' },
        { key: 'cash', label: 'Caixa', type: 'money' },
      ]
      const rows = [
        { item: 'Aluguéis devidos no período', competence: s.competence.rent, cash: null },
        { item: 'Km excedente', competence: s.competence.km_excess, cash: null },
        { item: 'Juros e multas', competence: s.competence.surcharges, cash: null },
        { item: 'Descontos concedidos', competence: -s.competence.discounts, cash: null },
        { item: 'Receita de locação / valores recebidos', competence: s.competence.revenue, cash: s.cash.received },
        { item: 'Manutenção', competence: -s.competence.maintenance, cash: -s.cash.maintenance_paid },
        { item: '   preventiva', competence: -s.competence.maintenance_preventive, cash: null },
        { item: '   corretiva', competence: -s.competence.maintenance_corrective, cash: null },
        { item: 'Resultado operacional de locação', competence: s.competence.rental_result, cash: null },
        { item: 'Outras despesas operacionais', competence: -s.competence.expenses, cash: -s.cash.expenses_paid },
        { item: 'Resultado operacional geral', competence: s.competence.result, cash: s.cash.result },
        { item: 'Contas a receber (vencimento no período)', competence: s.receivables.open, cash: null },
        { item: `Vencido e não pago (${s.receivables.overdue_count} parcela(s))`, competence: s.receivables.overdue, cash: null },
        { item: `Inadimplência: ${String(s.receivables.default_rate).replace('.', ',')}% do valor vencido no período`, competence: null, cash: null },
        { item: 'Cauções recebidas (fora do resultado)', competence: null, cash: s.deposits.received },
        { item: 'Cauções retidas por desconto (fora do resultado)', competence: null, cash: s.deposits.retained },
        { item: 'Cauções devolvidas (fora do resultado)', competence: null, cash: -s.deposits.refunded },
      ]
      const extra = [
        'Competência: aluguéis pelo vencimento, manutenções pela data do serviço e despesas pela data da despesa.',
        'Caixa: valores efetivamente recebidos e pagos no período (estornos excluídos).',
      ]
      if (f.driverId || rentalId) extra.push('Despesas operacionais não pertencem a motorista ou locação e ficam fora deste filtro.')
      return { title, columns, rows, totals: null, notes: [...notes, ...extra], truncated: false }
    }

    case 'veiculos': {
      const data = await getFinanceByVehicle(f.period, { vehicleId: f.vehicleId ?? undefined })
      const columns: Column[] = [
        { key: 'vehicle', label: 'Veículo', type: 'text', width: 2.2 },
        { key: 'status', label: 'Situação', type: 'text' },
        { key: 'revenue', label: 'Receita (comp.)', type: 'money', total: true },
        { key: 'maintenance', label: 'Manutenção', type: 'money', total: true },
        { key: 'expenses', label: 'Despesas', type: 'money', total: true },
        { key: 'result_competence', label: 'Resultado (comp.)', type: 'money', total: true },
        { key: 'received', label: 'Recebido', type: 'money', total: true },
        { key: 'paid', label: 'Pago', type: 'money', total: true },
        { key: 'result_cash', label: 'Resultado (caixa)', type: 'money', total: true },
      ]
      const rows = data.map((v) => ({
        vehicle: `${formatPlate(v.plate)} · ${v.brand} ${v.model}`,
        status: VEHICLE_STATUS[v.vehicle_status].label,
        revenue: Number(v.revenue), maintenance: Number(v.maintenance), expenses: Number(v.expenses),
        result_competence: Number(v.result_competence), received: Number(v.received),
        paid: sumMoney([Number(v.maintenance_paid), Number(v.expenses_paid)]), result_cash: Number(v.result_cash),
        _id: v.vehicle_id,
      }))
      return {
        title, columns, rows, totals: totalsFor(columns, rows),
        notes: [...notes, 'Despesas operacionais sem veículo (operação geral) não entram no resultado por veículo.'], truncated: false,
      }
    }

    case 'receber': {
      let q = supabase
        .from('receivables')
        .select('id, kind, installment_number, due_date, period_start, period_end, original_amount, surcharge_amount, extra_discount, updated_amount, amount_paid, balance_amount, status, paid_at, rental:rentals!inner(id, number), driver:drivers!inner(full_name), vehicle:vehicles!inner(plate)')
        .gte('due_date', from).lte('due_date', to)
      if (f.vehicleId) q = q.eq('vehicle_id', f.vehicleId)
      if (f.driverId) q = q.eq('driver_id', f.driverId)
      if (rentalId) q = q.eq('rental_id', rentalId)
      switch (f.situation) {
        case 'abertas': q = q.in('status', ['em_aberto', 'parcialmente_pago']); break
        case 'vencidas': q = q.in('status', ['em_aberto', 'parcialmente_pago']).lt('due_date', today); break
        case 'pagas': q = q.eq('status', 'pago'); break
        case 'canceladas': q = q.eq('status', 'cancelado'); break
        default: q = q.neq('status', 'cancelado')
      }
      const { data, error } = await q.order('due_date').order('installment_number').limit(MAX_ROWS + 1)
      if (error) throw error
      type Row = {
        id: string; kind: Enums['receivable_kind']; installment_number: number; due_date: string; period_start: string | null; period_end: string | null
        original_amount: number; surcharge_amount: number; extra_discount: number; updated_amount: number; amount_paid: number; balance_amount: number
        status: Enums['receivable_status']; paid_at: string | null; rental: { id: string; number: number }; driver: { full_name: string }; vehicle: { plate: string }
      }
      const list = (data ?? []) as unknown as Row[]
      const columns: Column[] = [
        { key: 'due_date', label: 'Vencimento', type: 'date' },
        { key: 'rental', label: 'Locação', type: 'text' },
        { key: 'driver', label: 'Motorista', type: 'text', width: 2 },
        { key: 'plate', label: 'Placa', type: 'text' },
        { key: 'item', label: 'Referente a', type: 'text', width: 1.6 },
        { key: 'original', label: 'Original', type: 'money', total: true },
        { key: 'surcharge', label: 'Juros/multa', type: 'money', total: true },
        { key: 'discount', label: 'Descontos', type: 'money', total: true },
        { key: 'updated', label: 'Atualizado', type: 'money', total: true },
        { key: 'paid', label: 'Pago', type: 'money', total: true },
        { key: 'balance', label: 'Saldo', type: 'money', total: true },
        { key: 'situation', label: 'Situação', type: 'text' },
      ]
      const rows = list.slice(0, MAX_ROWS).map((r) => ({
        due_date: r.due_date,
        rental: formatRentalNumber(r.rental.number),
        driver: r.driver.full_name,
        plate: formatPlate(r.vehicle.plate),
        item: r.kind === 'aluguel' ? `Parcela ${r.installment_number}${r.period_start ? ` (${formatDate(r.period_start)} a ${formatDate(r.period_end)})` : ''}` : RECEIVABLE_KINDS[r.kind],
        original: Number(r.original_amount), surcharge: Number(r.surcharge_amount), discount: Number(r.extra_discount),
        updated: Number(r.updated_amount), paid: Number(r.amount_paid), balance: r.status === 'cancelado' ? 0 : Number(r.balance_amount),
        situation: RECEIVABLE_SITUATION[receivableSituation(r.status, r.due_date, today)].label,
        _href: `/financeiro/parcelas/${r.id}`,
      }))
      return { title, columns, rows, totals: totalsFor(columns, rows), notes, truncated: list.length > MAX_ROWS }
    }

    case 'recebimentos': {
      let q = supabase
        .from('payments')
        .select('id, receipt_number, paid_on, amount, method, reference, reversed_at, reversal_reason, receivable:receivables!inner(kind, installment_number, due_date), rental:rentals!inner(number), driver:drivers!inner(full_name), vehicle:vehicles!inner(plate)')
        .gte('paid_on', from).lte('paid_on', to)
      if (f.vehicleId) q = q.eq('vehicle_id', f.vehicleId)
      if (f.driverId) q = q.eq('driver_id', f.driverId)
      if (rentalId) q = q.eq('rental_id', rentalId)
      q = f.situation === 'estornados' ? q.not('reversed_at', 'is', null) : q.is('reversed_at', null)
      const { data, error } = await q.order('paid_on').order('receipt_number').limit(MAX_ROWS + 1)
      if (error) throw error
      type Row = {
        id: string; receipt_number: number; paid_on: string; amount: number; method: Enums['payment_method']; reference: string | null
        reversed_at: string | null; reversal_reason: string | null
        receivable: { kind: Enums['receivable_kind']; installment_number: number; due_date: string }
        rental: { number: number }; driver: { full_name: string }; vehicle: { plate: string }
      }
      const list = (data ?? []) as unknown as Row[]
      const columns: Column[] = [
        { key: 'paid_on', label: 'Data', type: 'date' },
        { key: 'receipt', label: 'Recibo', type: 'int' },
        { key: 'driver', label: 'Motorista', type: 'text', width: 2 },
        { key: 'plate', label: 'Placa', type: 'text' },
        { key: 'rental', label: 'Locação', type: 'text' },
        { key: 'item', label: 'Referente a', type: 'text', width: 1.6 },
        { key: 'method', label: 'Forma', type: 'text' },
        { key: 'amount', label: 'Valor', type: 'money', total: true },
        ...(f.situation === 'estornados' ? [{ key: 'reversal', label: 'Motivo do estorno', type: 'text' as const, width: 2 }] : []),
      ]
      const rows = list.slice(0, MAX_ROWS).map((r) => ({
        paid_on: r.paid_on, receipt: r.receipt_number, driver: r.driver.full_name, plate: formatPlate(r.vehicle.plate),
        rental: formatRentalNumber(r.rental.number),
        item: `${r.receivable.kind === 'aluguel' ? `Parcela ${r.receivable.installment_number}` : 'Km excedente'} · venc. ${formatDate(r.receivable.due_date)}`,
        method: PAYMENT_METHODS[r.method], amount: Number(r.amount), reversal: r.reversal_reason,
        _href: `/financeiro/recebimentos/${r.id}`,
      }))
      return { title, columns, rows, totals: totalsFor(columns, rows), notes, truncated: list.length > MAX_ROWS }
    }

    case 'despesas': {
      const wantMaint = !f.category || f.category.startsWith('m:')
      const wantExp = !f.category || f.category.startsWith('e:')
      const status = f.situation as Enums['payable_status'] | undefined
      const [maint, exp] = await Promise.all([
        wantMaint
          ? (() => {
              let q = supabase
                .from('maintenance_records')
                .select('id, kind, description, service_date, supplier, total_amount, payment_status, paid_on, vehicle:vehicles!inner(plate), category:maintenance_categories!inner(name)')
                .gte('service_date', from).lte('service_date', to)
              if (f.vehicleId) q = q.eq('vehicle_id', f.vehicleId)
              if (f.category) q = q.eq('category_id', f.category.slice(2))
              q = status ? q.eq('payment_status', status) : q.neq('payment_status', 'cancelado')
              return q.limit(MAX_ROWS + 1)
            })()
          : Promise.resolve({ data: [], error: null }),
        wantExp
          ? (() => {
              let q = supabase
                .from('expenses')
                .select('id, category, description, competence_date, supplier, amount, status, paid_on, vehicle:vehicles(plate)')
                .gte('competence_date', from).lte('competence_date', to)
              if (f.vehicleId) q = q.eq('vehicle_id', f.vehicleId)
              if (f.category) q = q.eq('category', f.category.slice(2) as Enums['expense_category'])
              q = status ? q.eq('status', status) : q.neq('status', 'cancelado')
              return q.limit(MAX_ROWS + 1)
            })()
          : Promise.resolve({ data: [], error: null }),
      ])
      if (maint.error) throw maint.error
      if (exp.error) throw exp.error
      type M = { id: string; kind: Enums['maintenance_kind']; description: string; service_date: string; supplier: string | null; total_amount: number; payment_status: Enums['payable_status']; paid_on: string | null; vehicle: { plate: string }; category: { name: string } }
      type E = { id: string; category: Enums['expense_category']; description: string; competence_date: string; supplier: string | null; amount: number; status: Enums['payable_status']; paid_on: string | null; vehicle: { plate: string } | null }
      const rows = [
        ...((maint.data ?? []) as unknown as M[]).map((m) => ({
          date: m.service_date, type: `Manutenção ${MAINTENANCE_KINDS[m.kind].toLowerCase()}`, category: m.category.name, description: m.description,
          vehicle: formatPlate(m.vehicle.plate), supplier: m.supplier, amount: Number(m.total_amount),
          status: PAYABLE_STATUS[m.payment_status].label, paid_on: m.paid_on, _href: `/manutencao/${m.id}`,
        })),
        ...((exp.data ?? []) as unknown as E[]).map((e) => ({
          date: e.competence_date, type: 'Despesa operacional', category: EXPENSE_CATEGORIES[e.category], description: e.description,
          vehicle: e.vehicle ? formatPlate(e.vehicle.plate) : 'Operação geral', supplier: e.supplier, amount: Number(e.amount),
          status: PAYABLE_STATUS[e.status].label, paid_on: e.paid_on, _href: `/financeiro/despesas/${e.id}`,
        })),
      ].sort((a, b) => a.date.localeCompare(b.date))
      const columns: Column[] = [
        { key: 'date', label: 'Data', type: 'date' },
        { key: 'type', label: 'Tipo', type: 'text', width: 1.5 },
        { key: 'category', label: 'Categoria', type: 'text', width: 1.4 },
        { key: 'description', label: 'Descrição', type: 'text', width: 2.4 },
        { key: 'vehicle', label: 'Veículo', type: 'text' },
        { key: 'supplier', label: 'Fornecedor', type: 'text', width: 1.4 },
        { key: 'amount', label: 'Valor', type: 'money', total: true },
        { key: 'status', label: 'Situação', type: 'text' },
        { key: 'paid_on', label: 'Pago em', type: 'date' },
      ]
      const truncated = rows.length > MAX_ROWS
      const shown = rows.slice(0, MAX_ROWS)
      return { title, columns, rows: shown, totals: totalsFor(columns, shown), notes, truncated }
    }

    case 'manutencao_categorias': {
      const data = await getMaintenanceByCategory(f.period, f.vehicleId)
      const columns: Column[] = [
        { key: 'category', label: 'Categoria', type: 'text', width: 2 },
        { key: 'kind', label: 'Tipo', type: 'text' },
        { key: 'records', label: 'Registros', type: 'int' },
        { key: 'total', label: 'Total', type: 'money', total: true },
      ]
      const rows = data.map((c) => ({ category: c.category_name, kind: MAINTENANCE_KINDS[c.kind], records: Number(c.records), total: Number(c.total) }))
      return { title, columns, rows, totals: totalsFor(columns, rows), notes, truncated: false }
    }

    case 'caucoes': {
      let q = supabase.from('rental_deposits').select('*, driver:drivers(full_name), vehicle:vehicles(plate)').gt('contracted', 0)
      if (f.vehicleId) q = q.eq('vehicle_id', f.vehicleId)
      if (f.driverId) q = q.eq('driver_id', f.driverId)
      if (rentalId) q = q.eq('rental_id', rentalId)
      switch (f.situation) {
        case 'a_receber': q = q.neq('status', 'cancelada').gt('to_receive', 0); break
        case 'com_saldo': q = q.gt('balance', 0); break
        case 'a_devolver': q = q.gt('balance', 0).in('status', ['encerrada', 'cancelada']); break
      }
      const { data, error } = await q.order('number').limit(MAX_ROWS + 1)
      if (error) throw error
      type Row = {
        rental_id: string; number: number; status: Enums['rental_status']; contracted: number; received: number; discounted: number
        refunded: number; balance: number; to_receive: number; driver: { full_name: string } | null; vehicle: { plate: string } | null
      }
      const list = (data ?? []) as unknown as Row[]
      const columns: Column[] = [
        { key: 'rental', label: 'Locação', type: 'text' },
        { key: 'driver', label: 'Motorista', type: 'text', width: 2 },
        { key: 'plate', label: 'Placa', type: 'text' },
        { key: 'status', label: 'Situação', type: 'text' },
        { key: 'contracted', label: 'Contratada', type: 'money', total: true },
        { key: 'received', label: 'Recebida', type: 'money', total: true },
        { key: 'discounted', label: 'Descontada', type: 'money', total: true },
        { key: 'refunded', label: 'Devolvida', type: 'money', total: true },
        { key: 'balance', label: 'Saldo', type: 'money', total: true },
        { key: 'to_receive', label: 'A receber', type: 'money', total: true },
      ]
      const rows = list.slice(0, MAX_ROWS).map((r) => ({
        rental: formatRentalNumber(r.number), driver: r.driver?.full_name ?? '', plate: r.vehicle ? formatPlate(r.vehicle.plate) : '',
        status: RENTAL_STATUS[r.status].label, contracted: Number(r.contracted), received: Number(r.received), discounted: Number(r.discounted),
        refunded: Number(r.refunded), balance: Number(r.balance), to_receive: r.status === 'cancelada' ? 0 : Number(r.to_receive),
        _href: `/locacoes/${r.rental_id}?aba=caucao`,
      }))
      return {
        title, columns, rows, totals: totalsFor(columns, rows),
        notes: [...notes.filter((n) => !n.startsWith('Período')), 'Saldos atuais (cauções não dependem de período). Cauções não são receita de aluguel.'],
        truncated: list.length > MAX_ROWS,
      }
    }

    case 'vistorias': {
      // Período pela data e hora da vistoria, no horário de Brasília.
      const start = localDateTimeToISO(`${from}T00:00`) ?? `${from}T03:00:00Z`
      const endIso = localDateTimeToISO(`${to}T23:59`)
      const end = endIso ? new Date(Date.parse(endIso) + 60_000).toISOString() : `${to}T23:59:59Z`
      let q = supabase
        .from('inspections')
        .select('id, number, kind, status, performed_at, odometer_km, fuel_level, general_condition, checklist, accessories, rental:rentals!inner(number), driver:drivers!inner(full_name), vehicle:vehicles!inner(plate)')
        .gte('performed_at', start).lt('performed_at', end)
      if (f.vehicleId) q = q.eq('vehicle_id', f.vehicleId)
      if (f.driverId) q = q.eq('driver_id', f.driverId)
      if (rentalId) q = q.eq('rental_id', rentalId)
      switch (f.situation) {
        case 'concluidas': case 'com_avarias': q = q.eq('status', 'concluida'); break
        case 'andamento': q = q.eq('status', 'rascunho'); break
        case 'canceladas': q = q.eq('status', 'cancelada'); break
        default: q = q.neq('status', 'cancelada')
      }
      const { data, error } = await q.order('performed_at').limit(MAX_ROWS + 1)
      if (error) throw error
      type Row = {
        id: string; number: number; kind: Enums['inspection_kind']; status: Enums['inspection_status']; performed_at: string
        odometer_km: number | null; fuel_level: number | null; general_condition: Enums['inspection_condition'] | null
        checklist: unknown; accessories: string[]; rental: { number: number }; driver: { full_name: string }; vehicle: { plate: string }
      }
      let list = ((data ?? []) as unknown as Row[]).map((r) => ({ ...r, damages: damagedItems(r.checklist as Checklist) }))
      if (f.situation === 'com_avarias') list = list.filter((r) => r.damages.length > 0)
      const columns: Column[] = [
        { key: 'number', label: 'Vistoria', type: 'text' },
        { key: 'date', label: 'Data', type: 'date' },
        { key: 'kind', label: 'Tipo', type: 'text' },
        { key: 'rental', label: 'Locação', type: 'text' },
        { key: 'driver', label: 'Motorista', type: 'text', width: 2 },
        { key: 'plate', label: 'Placa', type: 'text' },
        { key: 'km', label: 'Km', type: 'int' },
        { key: 'fuel', label: 'Combustível', type: 'text' },
        { key: 'condition', label: 'Condições', type: 'text' },
        { key: 'damages', label: 'Avarias', type: 'text', width: 2 },
        { key: 'status', label: 'Situação', type: 'text' },
      ]
      const rows = list.slice(0, MAX_ROWS).map((r) => ({
        number: formatInspectionNumber(r.number), date: isoDateBR(r.performed_at),
        kind: INSPECTION_KINDS[r.kind], rental: formatRentalNumber(r.rental.number), driver: r.driver.full_name,
        plate: formatPlate(r.vehicle.plate), km: r.odometer_km, fuel: fuelLabel(r.fuel_level),
        condition: r.general_condition ? CONDITIONS[r.general_condition] : '—',
        damages: r.damages.length ? r.damages.map((x) => x.label).join(', ') : 'Nenhuma',
        status: INSPECTION_STATUS[r.status].label, _href: `/vistorias/${r.id}`,
      }))
      return { title, columns, rows, totals: null, notes, truncated: list.length > MAX_ROWS }
    }
  }
}

/** Data (AAAA-MM-DD) de um instante no horário de Brasília. */
function isoDateBR(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}
