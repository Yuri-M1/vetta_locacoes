import { formatCep } from '@/lib/br/cep'
import { formatCpf } from '@/lib/br/cpf'
import { formatPhone } from '@/lib/br/phone'
import type { DriverInput } from '@/schemas/drivers'
import type { Database } from '@/types/database'

// Fora do módulo 'use client' do formulário: usado também pelas páginas (servidor).
type DriverRow = Database['public']['Tables']['drivers']['Row']

export const EMPTY_DRIVER: DriverInput = {
  full_name: '', cpf: '', rg: '', rg_issuer: '', birth_date: '', marital_status: '', email: '', mobile_phone: '', whatsapp: '',
  address_zip: '', address_street: '', address_number: '', address_complement: '', address_district: '', address_city: '',
  address_state: '', cnh_number: '', cnh_category: 'B', cnh_expiry_date: '', cnh_ear: true, apps: ['uber'],
  experience_years: '', status: 'em_analise', status_reason: '', notes: '',
}

export function driverToForm(d: DriverRow): DriverInput {
  return {
    full_name: d.full_name, cpf: formatCpf(d.cpf), rg: d.rg ?? '', rg_issuer: d.rg_issuer ?? '', birth_date: d.birth_date,
    marital_status: d.marital_status ?? '', email: d.email ?? '', mobile_phone: formatPhone(d.mobile_phone),
    whatsapp: formatPhone(d.whatsapp), address_zip: formatCep(d.address_zip), address_street: d.address_street ?? '',
    address_number: d.address_number ?? '', address_complement: d.address_complement ?? '', address_district: d.address_district ?? '',
    address_city: d.address_city ?? '', address_state: d.address_state ?? '', cnh_number: d.cnh_number, cnh_category: d.cnh_category,
    cnh_expiry_date: d.cnh_expiry_date, cnh_ear: d.cnh_ear, apps: d.apps as DriverInput['apps'],
    experience_years: d.experience_years?.toString() ?? '', status: d.status, status_reason: d.status_reason ?? '', notes: d.notes ?? '',
  }
}
