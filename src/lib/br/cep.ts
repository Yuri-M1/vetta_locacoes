export function normalizeCep(value: string): string {
  return value.replace(/\D/g, '').slice(0, 8)
}

export function formatCep(value: string | null | undefined): string {
  const d = normalizeCep(value ?? '')
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

export type CepAddress = {
  street: string
  district: string
  city: string
  state: string
}

/**
 * Consulta o endereço pelo CEP no serviço público ViaCEP (https://viacep.com.br).
 * Envia apenas o CEP. Retorna null se o CEP não existir ou o serviço falhar —
 * nesse caso o usuário preenche o endereço manualmente.
 */
export async function lookupCep(cep: string, signal?: AbortSignal): Promise<CepAddress | null> {
  const digits = normalizeCep(cep)
  if (digits.length !== 8) return null
  try {
    const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`, { signal })
    if (!res.ok) return null
    const data = (await res.json()) as Record<string, string | boolean>
    if (data.erro) return null
    return {
      street: String(data.logradouro ?? ''),
      district: String(data.bairro ?? ''),
      city: String(data.localidade ?? ''),
      state: String(data.uf ?? ''),
    }
  } catch {
    return null
  }
}

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const
