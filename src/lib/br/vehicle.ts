/** Placa sem hífen e em maiúsculas: ABC1234 (antiga) ou ABC1D23 (Mercosul). */
export function normalizePlate(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7)
}

export function isValidPlate(value: string): boolean {
  // Sem cortar o tamanho: 'ABC12345' não pode virar 'ABC1234'.
  return /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
}

export function isMercosulPlate(value: string): boolean {
  return /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/.test(normalizePlate(value))
}

/** Exibição: ABC-1234 (antiga) ou ABC1D23 (Mercosul, sem hífen). */
export function formatPlate(value: string | null | undefined): string {
  const p = normalizePlate(value ?? '')
  if (p.length === 7 && /^[A-Z]{3}[0-9]{4}$/.test(p)) return `${p.slice(0, 3)}-${p.slice(3)}`
  return p
}

/** Máscara de digitação: aceita os dois padrões. */
export function maskPlate(value: string): string {
  return normalizePlate(value)
}

/**
 * Renavam: 11 dígitos (números antigos de 9 dígitos são completados com zeros à esquerda).
 * DV = (Σ 10 primeiros dígitos × 3,2,9,8,7,6,5,4,3,2) × 10 mod 11; resultado 10 → 0.
 */
export function normalizeRenavam(value: string): string {
  const d = value.replace(/\D/g, '')
  return d.length > 0 && d.length < 11 ? d.padStart(11, '0') : d
}

const RENAVAM_WEIGHTS = [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

export function isValidRenavam(value: string): boolean {
  const r = normalizeRenavam(value)
  if (!/^\d{11}$/.test(r) || /^(\d)\1{10}$/.test(r)) return false
  const sum = RENAVAM_WEIGHTS.reduce((acc, w, i) => acc + Number(r[i]) * w, 0)
  const dv = (sum * 10) % 11
  return (dv === 10 ? 0 : dv) === Number(r[10])
}

/** Chassi (VIN): 17 caracteres, sem I, O e Q. */
export function normalizeChassis(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17)
}

export function isValidChassis(value: string): boolean {
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
}
