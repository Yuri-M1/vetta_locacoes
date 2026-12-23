import 'server-only'
import { parseBRL } from '@/lib/br/money'
import { FIPE_CATEGORIES, type FipeCategory } from '@/lib/labels'

/**
 * Consulta à tabela FIPE (carros e utilitários, motos ou caminhões) pela API pública fipe.parallelum.com.br (espelho da tabela oficial
 * da Fundação Instituto de Pesquisas Econômicas). Sem chave: 500 consultas por dia por IP; com
 * FIPE_API_TOKEN (gratuito no site) o limite aumenta. Só dados públicos de veículos trafegam aqui.
 */
const BASE_URL = 'https://fipe.parallelum.com.br/api/v2'
const TIMEOUT_MS = 10_000
const LIST_TTL_MS = 6 * 60 * 60 * 1000
const PRICE_TTL_MS = 60 * 60 * 1000
const MAX_CACHE = 500

export type FipeOption = { code: string; name: string }
export type FipePrice = {
  price: number
  brand: string
  model: string
  modelYear: number
  zeroKm: boolean
  fuel: string
  codeFipe: string
  referenceMonth: string
}

export class FipeError extends Error {}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

const BRAND_OR_MODEL = /^\d{1,6}$/
const YEAR = /^\d{4,5}-\d{1,2}$/
/** A FIPE usa o ano-modelo 32000 para veículos zero quilômetro. */
const ZERO_KM_YEAR = 32000

const cache = new Map<string, { expires: number; value: unknown }>()

export class FipeClient {
  constructor(
    private readonly token: string | undefined = process.env.FIPE_API_TOKEN || undefined,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly now: () => number = Date.now,
    private readonly category: FipeCategory = 'cars',
  ) {
    if (!(category in FIPE_CATEGORIES)) throw new FipeError('Tabela FIPE inválida.')
  }

  private async get<T>(relative: string, ttl: number): Promise<T> {
    const path = `/${this.category}${relative}`
    const hit = cache.get(path)
    if (hit && hit.expires > this.now()) return hit.value as T
    let res: Response
    try {
      res = await this.fetchImpl(`${BASE_URL}${path}`, {
        headers: { Accept: 'application/json', ...(this.token ? { 'X-Subscription-Token': this.token } : {}) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      throw new FipeError('Não foi possível consultar a tabela FIPE agora. Tente novamente ou informe o valor manualmente.')
    }
    if (res.status === 429) {
      throw new FipeError('O limite diário de consultas à tabela FIPE foi atingido. Tente amanhã ou informe o valor manualmente.')
    }
    if (res.status === 404) throw new FipeError('Veículo não encontrado na tabela FIPE.')
    if (!res.ok) throw new FipeError('A consulta à tabela FIPE falhou. Tente novamente ou informe o valor manualmente.')
    const value = (await res.json()) as T
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string)
    cache.set(path, { expires: this.now() + ttl, value })
    return value
  }

  private async options(path: string): Promise<FipeOption[]> {
    const data = await this.get<unknown>(path, LIST_TTL_MS)
    if (!Array.isArray(data)) throw new FipeError('Resposta inesperada da tabela FIPE.')
    return data
      .filter((o): o is { code: unknown; name: unknown } => Boolean(o) && typeof o === 'object')
      .map((o) => ({ code: String(o.code), name: String(o.name) }))
      .filter((o) => o.code && o.name)
  }

  brands() {
    return this.options('/brands')
  }

  async models(brand: string) {
    if (!BRAND_OR_MODEL.test(brand)) throw new FipeError('Marca inválida.')
    return this.options(`/brands/${brand}/models`)
  }

  async years(brand: string, model: string) {
    if (!BRAND_OR_MODEL.test(brand) || !BRAND_OR_MODEL.test(model)) throw new FipeError('Modelo inválido.')
    return this.options(`/brands/${brand}/models/${model}/years`)
  }

  async price(brand: string, model: string, year: string): Promise<FipePrice> {
    if (!BRAND_OR_MODEL.test(brand) || !BRAND_OR_MODEL.test(model) || !YEAR.test(year)) throw new FipeError('Ano inválido.')
    const data = await this.get<Record<string, unknown>>(`/brands/${brand}/models/${model}/years/${year}`, PRICE_TTL_MS)
    const price = typeof data?.price === 'string' ? parseBRL(data.price) : null
    if (price === null || price <= 0) throw new FipeError('A tabela FIPE não informou o valor deste veículo.')
    const modelYear = Number(data.modelYear)
    return {
      price,
      brand: String(data.brand ?? ''),
      model: String(data.model ?? ''),
      modelYear: Number.isInteger(modelYear) ? modelYear : 0,
      zeroKm: modelYear === ZERO_KM_YEAR,
      fuel: String(data.fuel ?? ''),
      codeFipe: String(data.codeFipe ?? '').slice(0, 20),
      referenceMonth: String(data.referenceMonth ?? '').slice(0, 40),
    }
  }
}

/** Apenas para testes. */
export function clearFipeCache() {
  cache.clear()
}
