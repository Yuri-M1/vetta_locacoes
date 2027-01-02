// Endereço do formulário do motorista interessado. Sem dependências: importado também pelo proxy.

/** Endereço público do formulário (subdomínio do anúncio pago). */
export const DRIVER_SIGNUP_BASE_URL = (process.env.NEXT_PUBLIC_DRIVER_SIGNUP_URL || 'https://cadastromotorista.rodatrampo.com').replace(/\/+$/, '')

export function driverSignupUrl(code: string): string {
  return `${DRIVER_SIGNUP_BASE_URL}/${code}`
}

/** Host do subdomínio (o proxy reescreve cadastromotorista.rodatrampo.com/{código} para /cadastro-motorista/{código}). */
export function driverSignupHost(): string | null {
  try {
    return new URL(DRIVER_SIGNUP_BASE_URL).host.toLowerCase()
  } catch {
    return null
  }
}

export const isPublicCode = (code: unknown): code is string => typeof code === 'string' && /^[0-9a-zA-Z]{6,20}$/.test(code)
