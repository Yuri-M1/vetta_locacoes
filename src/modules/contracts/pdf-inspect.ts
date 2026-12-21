/**
 * Inspeção de PDFs (pura; roda no navegador e no servidor).
 * A detecção de assinatura é só um indício técnico (campo de assinatura digital no arquivo):
 * a validade jurídica é conferida pela equipe no validador oficial (validar.iti.gov.br).
 */

const decoder = new TextDecoder('latin1')

export function isPdf(bytes: Uint8Array): boolean {
  return bytes.length > 5 && decoder.decode(bytes.subarray(0, 5)) === '%PDF-'
}

/** true quando o PDF tem dicionário de assinatura digital (/ByteRange com /Sig ou filtros PKCS#7/CAdES). */
export function hasDigitalSignature(bytes: Uint8Array): boolean {
  const text = decoder.decode(bytes)
  if (!text.includes('/ByteRange')) return false
  return /\/Type\s*\/Sig\b|\/FT\s*\/Sig\b|\/SubFilter\s*\/(adbe\.pkcs7|ETSI\.CAdES)/.test(text)
}
