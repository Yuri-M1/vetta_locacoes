import 'server-only'
import { timingSafeEqual } from 'node:crypto'

/**
 * Cliente mínimo da API v3 do Asaas (cobrança das mensalidades do Rodatrampo).
 * Somente servidor: a chave (ASAAS_API_KEY) nunca vai para o navegador.
 * Sem chave configurada não há cliente — a interface mostra "não configurado", nunca simula.
 */

export const ASAAS_PRODUCTION_URL = 'https://api.asaas.com/v3'
export const ASAAS_SANDBOX_URL = 'https://api-sandbox.asaas.com/v3'
const USER_AGENT = 'Rodatrampo/1.0'
const TIMEOUT_MS = 20_000

export type AsaasEnvironment = 'producao' | 'sandbox'

export type AsaasConfig = { apiKey: string; baseUrl: string; environment: AsaasEnvironment }

const env = (name: string) => process.env[name]?.trim() || ''

/**
 * Ambiente pelo prefixo da chave ($aact_prod_… = produção; $aact_hmlg_… = sandbox), para
 * nunca mandar a chave de um ambiente para o outro. ASAAS_ENV só decide chaves sem prefixo.
 */
export function asaasConfig(): AsaasConfig | null {
  const apiKey = env('ASAAS_API_KEY')
  if (!apiKey) return null
  const environment: AsaasEnvironment = apiKey.startsWith('$aact_prod_') ? 'producao'
    : apiKey.startsWith('$aact_hmlg_') ? 'sandbox'
    : env('ASAAS_ENV') === 'producao' || env('ASAAS_ENV') === 'production' ? 'producao' : 'sandbox'
  return { apiKey, environment, baseUrl: environment === 'producao' ? ASAAS_PRODUCTION_URL : ASAAS_SANDBOX_URL }
}

/** Token que o Asaas envia no cabeçalho asaas-access-token dos webhooks (32 a 255 caracteres). */
export function asaasWebhookToken(): string | null {
  const token = env('ASAAS_WEBHOOK_TOKEN')
  return token.length >= 32 ? token : null
}

export function safeEqual(received: string | null, expected: string): boolean {
  if (!received) return false
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export class AsaasError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** true quando a requisição pode ter sido executada (timeout/rede/5xx): conferir antes de repetir. */
    readonly uncertain: boolean,
  ) {
    super(message)
    this.name = 'AsaasError'
  }
}

export type AsaasCustomerInput = {
  name: string
  cpfCnpj: string
  email: string
  mobilePhone?: string | null
  externalReference: string
}

export type AsaasPayment = {
  id: string
  customer: string
  status: string
  value: number
  netValue?: number
  dueDate: string
  billingType: string
  invoiceUrl?: string | null
  bankSlipUrl?: string | null
  externalReference?: string | null
}

type List<T> = { data: T[]; hasMore?: boolean }

export class AsaasClient {
  constructor(
    private readonly config: AsaasConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get environment() {
    return this.config.environment
  }

  private async request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    let res: Response
    try {
      res = await this.fetchImpl(`${this.config.baseUrl}${path}`, {
        method,
        headers: {
          access_token: this.config.apiKey,
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      })
    } catch {
      throw new AsaasError('Asaas indisponível no momento.', 0, method !== 'GET')
    }
    const text = await res.text()
    let json: unknown = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    if (!res.ok) {
      throw new AsaasError(asaasProblem(res.status, json), res.status, res.status >= 500 && method !== 'GET')
    }
    return json as T
  }

  async findCustomerByReference(reference: string): Promise<{ id: string } | null> {
    const r = await this.request<List<{ id: string; deleted?: boolean }>>('GET', `/customers?externalReference=${encodeURIComponent(reference)}&limit=10`)
    return r?.data?.find((c) => !c.deleted) ?? null
  }

  /** Cria o cliente ou atualiza o existente (mesma referência = mesma locadora). */
  async upsertCustomer(input: AsaasCustomerInput): Promise<{ id: string }> {
    const body = {
      name: input.name,
      cpfCnpj: input.cpfCnpj,
      email: input.email,
      ...(input.mobilePhone ? { mobilePhone: input.mobilePhone } : {}),
      externalReference: input.externalReference,
      notificationDisabled: false,
    }
    const existing = await this.findCustomerByReference(input.externalReference)
    if (existing) return this.request<{ id: string }>('PUT', `/customers/${encodeURIComponent(existing.id)}`, body)
    return this.request<{ id: string }>('POST', '/customers', body)
  }

  async findPaymentByReference(reference: string): Promise<AsaasPayment | null> {
    const r = await this.request<List<AsaasPayment & { deleted?: boolean }>>('GET', `/payments?externalReference=${encodeURIComponent(reference)}&limit=10`)
    return r?.data?.find((p) => !p.deleted) ?? null
  }

  /** Cobrança avulsa; billingType UNDEFINED deixa o cliente escolher Pix, boleto ou cartão na fatura. */
  createPayment(input: { customer: string; value: number; dueDate: string; description: string; externalReference: string }) {
    return this.request<AsaasPayment>('POST', '/payments', {
      customer: input.customer,
      billingType: 'UNDEFINED',
      value: input.value,
      dueDate: input.dueDate,
      description: input.description.slice(0, 500),
      externalReference: input.externalReference,
    })
  }

  async deletePayment(id: string): Promise<void> {
    await this.request<unknown>('DELETE', `/payments/${encodeURIComponent(id)}`)
  }
}

/** Mensagem de erro do Asaas para registro/exibição (sem a chave nem dados do cliente). */
export function asaasProblem(status: number, json: unknown): string {
  const errors = (json as { errors?: { description?: string }[] } | null)?.errors
  const first = errors?.map((e) => e.description).filter(Boolean).join(' ')
  if (status === 401) return 'Chave do Asaas inválida ou de outro ambiente.'
  if (first) return first.slice(0, 300)
  return `Asaas respondeu ${status}.`
}

export function getAsaasClient(): AsaasClient | null {
  const config = asaasConfig()
  return config ? new AsaasClient(config) : null
}
