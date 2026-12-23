import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import type { VehicleInput } from '@/schemas/vehicles'
import type { Database } from '@/types/database'

// Fora do módulo 'use client' do formulário: usado também pelas páginas (servidor).
type VehicleRow = Database['public']['Tables']['vehicles']['Row']

export function emptyVehicle(vehicleTypeId = ''): VehicleInput {
  const year = new Date().getFullYear().toString()
  return {
    vehicle_type_id: vehicleTypeId, brand: '', model: '', version: '', manufacture_year: year, model_year: year, color: '', plate: '', renavam: '',
    chassis: '', fuel: 'flex', engine: '', odometer_km: '', licensing_due_date: '', ipva_due_date: '', has_insurance: false,
    insurer: '', insurance_policy_number: '', insurance_due_date: '', acquisition_date: '', acquisition_value: '',
    acquisition_type: '', acquisition_notes: '', status: 'disponivel', notes: '',
  }
}

export function vehicleToForm(v: VehicleRow): VehicleInput {
  return {
    vehicle_type_id: v.vehicle_type_id, brand: v.brand, model: v.model, version: v.version ?? '', manufacture_year: String(v.manufacture_year),
    model_year: String(v.model_year), color: v.color, plate: formatPlate(v.plate), renavam: v.renavam ?? '',
    chassis: v.chassis ?? '', fuel: v.fuel, engine: v.engine ?? '', odometer_km: String(v.odometer_km),
    licensing_due_date: v.licensing_due_date ?? '', ipva_due_date: v.ipva_due_date ?? '', has_insurance: v.has_insurance,
    insurer: v.insurer ?? '', insurance_policy_number: v.insurance_policy_number ?? '', insurance_due_date: v.insurance_due_date ?? '',
    acquisition_date: v.acquisition_date ?? '',
    acquisition_value: v.acquisition_value === null ? '' : formatBRL(v.acquisition_value).replace(/^R\$\s?/, ''),
    acquisition_type: v.acquisition_type ?? '', acquisition_notes: v.acquisition_notes ?? '', status: v.status, notes: v.notes ?? '',
  }
}
