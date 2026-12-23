import type { Database } from '@/types/database'

export type VehicleType = Database['public']['Tables']['vehicle_types']['Row']
export type VehicleTypeOption = Pick<VehicleType, 'id' | 'name' | 'base_kind' | 'active'>
