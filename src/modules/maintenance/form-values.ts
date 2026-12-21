import { toMoneyInput } from '@/lib/br/money'
import type { MaintenanceRecordInput, PlannedMaintenanceInput } from '@/schemas/maintenance'
import type { Database } from '@/types/database'

// Fora do módulo 'use client' do formulário: usado pelas páginas (servidor).
type Row = Database['public']['Tables']['maintenance_records']['Row']
type PlannedRow = Database['public']['Tables']['planned_maintenances']['Row']

export function emptyPlanned(date: string, vehicleId = ''): PlannedMaintenanceInput {
  return {
    vehicle_id: vehicleId, category_id: '', kind: 'preventiva', description: '', planned_date: date, planned_km: '', estimated_amount: '',
    supplier: '', notes: '',
  }
}

export function plannedToForm(p: PlannedRow): PlannedMaintenanceInput {
  return {
    vehicle_id: p.vehicle_id, category_id: p.category_id, kind: p.kind, description: p.description, planned_date: p.planned_date,
    planned_km: p.planned_km === null ? '' : String(p.planned_km), estimated_amount: Number(p.estimated_amount) ? toMoneyInput(p.estimated_amount) : '',
    supplier: p.supplier ?? '', notes: p.notes ?? '',
  }
}

export function emptyMaintenance(today: string, vehicleId = ''): MaintenanceRecordInput {
  return {
    vehicle_id: vehicleId, rental_id: '', category_id: '', kind: 'preventiva', description: '', service_date: today, odometer_km: '',
    supplier: '', labor_amount: '', parts_amount: '', payment_method: '', payment_status: 'pago', due_date: '', paid_on: today, notes: '',
    planned_maintenance_id: '',
  }
}

export function maintenanceToForm(m: Row): MaintenanceRecordInput {
  const money = (n: number) => (Number(n) ? toMoneyInput(n) : '')
  return {
    vehicle_id: m.vehicle_id, rental_id: m.rental_id ?? '', category_id: m.category_id, kind: m.kind, description: m.description,
    service_date: m.service_date, odometer_km: m.odometer_km === null ? '' : String(m.odometer_km), supplier: m.supplier ?? '',
    labor_amount: money(m.labor_amount), parts_amount: money(m.parts_amount), payment_method: m.payment_method ?? '',
    payment_status: m.payment_status === 'pago' ? 'pago' : 'pendente', due_date: m.due_date ?? '', paid_on: m.paid_on ?? '', notes: m.notes ?? '',
    planned_maintenance_id: m.planned_maintenance_id ?? '',
  }
}
