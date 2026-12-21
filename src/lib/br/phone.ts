import { parsePhoneNumberFromString } from 'libphonenumber-js/max'

/** Converte um telefone digitado (com ou sem DDI) para E.164. Retorna null se inválido. */
export function toE164(value: string): string | null {
  if (!value?.trim()) return null
  const phone = parsePhoneNumberFromString(value, 'BR')
  return phone?.isValid() ? phone.number : null
}

export function isValidPhone(value: string): boolean {
  return toE164(value) !== null
}

export function isMobilePhone(value: string): boolean {
  const phone = parsePhoneNumberFromString(value, 'BR')
  return Boolean(phone?.isValid() && phone.getType() === 'MOBILE')
}

/** Exibe no padrão nacional, ex.: (11) 98765-4321. Números estrangeiros ficam no formato internacional. */
export function formatPhone(value: string | null | undefined): string {
  if (!value) return ''
  const phone = parsePhoneNumberFromString(value, 'BR')
  if (!phone) return value
  return phone.country === 'BR' ? phone.formatNational() : phone.formatInternational()
}

/** Máscara progressiva para digitação: (11) 98765-4321 / (11) 3456-7890. */
export function maskPhone(value: string): string {
  const d = value.replace(/\D/g, '').slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}
