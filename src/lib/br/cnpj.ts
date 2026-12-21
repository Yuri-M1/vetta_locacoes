/**
 * CNPJ numérico e alfanumérico (IN RFB nº 2.229/2024, vigente desde jul/2026).
 * Formato: 12 caracteres [0-9A-Z] (raiz + ordem) + 2 dígitos verificadores numéricos.
 * Cálculo do DV: módulo 11, valor de cada caractere = código ASCII − 48.
 */
export function normalizeCnpj(value: string): string {
  return value.toUpperCase().replace(/[^0-9A-Z]/g, '')
}

const W1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
const W2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

function checkDigit(chars: string, weights: number[]): number {
  let sum = 0
  for (let i = 0; i < weights.length; i++) sum += (chars.charCodeAt(i) - 48) * weights[i]
  const rest = sum % 11
  return rest < 2 ? 0 : 11 - rest
}

export function isValidCnpj(value: string): boolean {
  const cnpj = normalizeCnpj(value)
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj)) return false
  if (/^(.)\1{13}$/.test(cnpj)) return false
  const dv1 = checkDigit(cnpj, W1)
  const dv2 = checkDigit(cnpj.slice(0, 12) + dv1, W2)
  return cnpj.endsWith(`${dv1}${dv2}`)
}

export function formatCnpj(value: string): string {
  const c = normalizeCnpj(value).slice(0, 14)
  return c
    .replace(/^(.{2})(.)/, '$1.$2')
    .replace(/^(.{2})\.(.{3})(.)/, '$1.$2.$3')
    .replace(/^(.{2})\.(.{3})\.(.{3})(.)/, '$1.$2.$3/$4')
    .replace(/\/(.{4})(.)/, '/$1-$2')
}

/** CPF (11 dígitos) ou CNPJ (14 caracteres). */
export function formatDocument(value: string): string {
  const n = normalizeCnpj(value)
  if (n.length <= 11 && /^\d*$/.test(n)) {
    return n.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2')
  }
  return formatCnpj(n)
}
