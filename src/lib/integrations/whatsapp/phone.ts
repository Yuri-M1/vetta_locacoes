import { WhatsappError } from './types'

/**
 * Número no formato que o WhatsApp exige para envio: DDI + DDD + número, só dígitos (E.164 sem "+").
 * Números brasileiros só com DDD + número (fixo com 10 dígitos ou celular com 11, começando por 9 depois
 * do DDD) recebem o DDI 55 automaticamente. Com "+" ou "00" na frente, ou com 12 a 15 dígitos, o número já
 * tem DDI e é mantido (inclui estrangeiros, ex.: +1).
 */
export function whatsappNumber(value: string): string {
  const raw = (value ?? '').trim()
  const hasCountryCode = /^(\+|00)/.test(raw)
  const digits = raw.replace(/\D/g, '').replace(hasCountryCode ? /^00/ : /^$/, '')
  // Sem "+"/"00": fixo com DDD (10 dígitos) ou celular com DDD (11 dígitos, 9 depois do DDD) é brasileiro.
  const national = !hasCountryCode && (digits.length === 10 || (digits.length === 11 && digits[2] === '9'))
  const full = national ? `55${digits}` : digits
  if (full.length < 10 || full.length > 15 || full.startsWith('0')) throw new WhatsappError('Número de WhatsApp do motorista inválido.')
  if (full.startsWith('55') && !/^55[1-9][1-9]\d{8,9}$/.test(full)) throw new WhatsappError('Número de WhatsApp do motorista inválido.')
  return full
}
