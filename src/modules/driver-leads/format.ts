import { formatCpf } from '@/lib/br/cpf'
import { formatPhone } from '@/lib/br/phone'
import { LEAD_APP_EXPERIENCE, LEAD_APPS, type LeadApp, type LeadAppExperience } from '@/lib/labels'
import { EMPTY_DRIVER } from '@/modules/drivers/form-values'
import type { DriverInput } from '@/schemas/drivers'
import type { Database } from '@/types/database'

// Funções puras do cadastro do motorista interessado (usadas no servidor, no navegador e nos testes).

export { driverSignupUrl, isPublicCode } from './links'

export type DriverLeadRow = Database['public']['Tables']['driver_leads']['Row']

export function consentText(company: string): string {
  return `Declaro que as informações são verdadeiras e autorizo a ${company} a tratar meus dados pessoais e documentos `
    + 'para análise cadastral e contato, conforme a LGPD (Lei nº 13.709/2018).'
}

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', 'fbclid', 'ref'] as const

/** Origem do cadastro (parâmetros do link do anúncio): só chaves conhecidas, valores curtos. */
export function sanitizeUtm(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const out: Record<string, string> = {}
  for (const key of UTM_KEYS) {
    const v = (value as Record<string, unknown>)[key]
    if (typeof v === 'string' && v.trim()) out[key] = v.trim().slice(0, 200)
  }
  return out
}

export const appsLabel = (apps: string[]) => apps.map((a) => LEAD_APPS[a as LeadApp] ?? a).join(', ')
export const experienceLabel = (v: string) => LEAD_APP_EXPERIENCE[v as LeadAppExperience] ?? v
export const yesNoLabel = (v: boolean | null) => (v == null ? 'Não informado' : v ? 'Sim' : 'Não')
export const workHours = (start: string, end: string) => `${start.slice(0, 5)} às ${end.slice(0, 5)}`

/**
 * Pré-preenche o cadastro de motorista a partir do interessado aprovado. A locadora completa o que
 * o formulário público não pede (data de nascimento, CNH e endereço separado em campos).
 */
export function leadToDriverForm(l: DriverLeadRow): DriverInput {
  const apps = [...new Set(l.apps.map((a) => (a === 'uber' || a === '99' || a === 'indrive' ? a : 'outros')))] as DriverInput['apps']
  const notes = [
    `Cadastro pelo link do anúncio (${l.vehicle_label}).`,
    `Endereço de moradia: ${l.home_address}`,
    l.parking_same_as_home ? null : `Pernoite do carro: ${l.parking_address}`,
    l.instagram ? `Instagram: @${l.instagram}` : null,
    `Referências: ${l.ref1_name} ${formatPhone(l.ref1_phone)}${l.ref1_relation ? ` (${l.ref1_relation})` : ''}; `
      + `${l.ref2_name} ${formatPhone(l.ref2_phone)}${l.ref2_relation ? ` (${l.ref2_relation})` : ''}`,
  ].filter(Boolean).join('\n')
  return {
    ...EMPTY_DRIVER,
    full_name: l.full_name,
    cpf: formatCpf(l.cpf),
    rg: l.rg,
    email: l.email,
    mobile_phone: formatPhone(l.whatsapp),
    whatsapp: formatPhone(l.whatsapp),
    apps: apps.length ? apps : EMPTY_DRIVER.apps,
    experience_years: l.app_experience === '4+' ? '4' : l.app_experience === '2-4' ? '2' : l.app_experience === '1-2' ? '1' : '0',
    status: 'em_analise',
    notes: notes.slice(0, 2000),
  }
}
