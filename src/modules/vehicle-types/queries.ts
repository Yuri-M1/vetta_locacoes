import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { VehicleType, VehicleTypeOption } from './types'

export async function listVehicleTypes(): Promise<VehicleType[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('vehicle_types').select('*').order('active', { ascending: false }).order('sort_order').order('name')
  if (error) throw error
  return data
}

/** Tipos para os formulários: os ativos e, se for o caso, o tipo atual do registro (mesmo inativo). */
export async function vehicleTypeOptions(currentId?: string | null): Promise<VehicleTypeOption[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('vehicle_types').select('id, name, base_kind, active').order('sort_order').order('name')
  if (error) throw error
  return data.filter((t) => t.active || t.id === currentId)
}
