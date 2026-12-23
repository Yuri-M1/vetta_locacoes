import 'server-only'
import type { MetaTemplate, NewMetaTemplate } from './meta-templates'
import { WhatsappError } from './types'
import { vonageProblem, type VonageAuth } from './vonage-auth'

export type VonageTemplatesConfig = { auth: VonageAuth; wabaId: string; baseUrl?: string }

type Component = { type?: string; format?: string; text?: string; buttons?: { type?: string; url?: string }[] }
type VonageTemplate = {
  id?: string
  name?: string
  language?: string
  status?: string
  category?: string
  rejected_reason?: string
  components?: Component[]
}

const TIMEOUT_MS = 20_000

/**
 * Modelos do WhatsApp pela API de modelos da Vonage (/v2/whatsapp-manager/wabas/{waba}/templates).
 * Exige JWT da aplicação Vonage. A aprovação continua sendo da Meta; a Vonage repassa o pedido.
 */
export class VonageTemplates {
  private readonly base: string

  constructor(private readonly config: VonageTemplatesConfig, private readonly fetchImpl: typeof fetch = fetch) {
    this.base = `${config.baseUrl ?? 'https://api.nexmo.com'}/v2/whatsapp-manager/wabas/${encodeURIComponent(config.wabaId)}/templates`
  }

  private async call<T>(url: string, init: RequestInit = {}): Promise<T> {
    if (!url.startsWith(this.base)) throw new WhatsappError('Endereço inesperado na paginação da Vonage.')
    let res: Response
    try {
      res = await this.fetchImpl(url, {
        ...init,
        headers: { Authorization: await this.config.auth.header(), Accept: 'application/json', ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      })
    } catch (e) {
      if (e instanceof WhatsappError) throw e
      throw new WhatsappError('Não foi possível consultar a Vonage. Tente novamente em instantes.', e instanceof Error ? e.message : String(e))
    }
    const body = (await res.json().catch(() => ({}))) as T
    if (!res.ok) {
      const p = vonageProblem(body, res.status)
      throw new WhatsappError(
        res.status === 401 || res.status === 403
          ? 'A Vonage recusou as credenciais da API de modelos. Confira VONAGE_APPLICATION_ID, VONAGE_PRIVATE_KEY e VONAGE_WABA_ID.'
          : `A Vonage recusou o pedido: ${p.detail}`,
        p.detail,
      )
    }
    return body
  }

  /** Todos os modelos da conta (segue a paginação até 500 modelos). */
  async list(): Promise<MetaTemplate[]> {
    const out: MetaTemplate[] = []
    let next: string | undefined = `${this.base}?limit=100`
    for (let page = 0; next && page < 5; page++) {
      const r: { templates?: VonageTemplate[]; paging?: { next?: string } } = await this.call(next)
      out.push(...(r.templates ?? []).map(toTemplate))
      next = r.paging?.next
    }
    return out
  }

  /** O modelo com este nome e idioma, ou null se não existir na conta. */
  async find(name: string, language: string): Promise<MetaTemplate | null> {
    const r = await this.call<{ templates?: VonageTemplate[] }>(`${this.base}?limit=100&name=${encodeURIComponent(name)}`)
    return (r.templates ?? []).map(toTemplate).find((t) => t.name === name && t.language === language) ?? null
  }

  /** Envia um modelo novo (só corpo) para a análise da Meta, pela Vonage. */
  async create(t: NewMetaTemplate): Promise<{ id: string; status: string }> {
    const body: Component & { example?: { body_text: string[][] } } = { type: 'BODY', text: t.body }
    if (t.examples.length) body.example = { body_text: [t.examples] }
    const r = await this.call<{ id?: string }>(this.base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: t.name, language: t.language, category: t.category, components: [body] }),
    })
    if (!r.id) throw new WhatsappError('A Vonage não confirmou o cadastro do modelo.')
    return { id: r.id, status: 'PENDING' }
  }
}

function toTemplate(t: VonageTemplate): MetaTemplate {
  const components = t.components ?? []
  const type = (c: Component) => (c.type ?? '').toUpperCase()
  const header = components.find((c) => type(c) === 'HEADER')
  const buttons = components.find((c) => type(c) === 'BUTTONS')?.buttons ?? []
  return {
    id: t.id ?? '',
    name: t.name ?? '',
    language: t.language ?? '',
    status: t.status ?? '',
    category: t.category ?? '',
    body: components.find((c) => type(c) === 'BODY')?.text ?? '',
    headerFormat: header?.format ?? null,
    needsExtraParams:
      Boolean(header?.format === 'TEXT' && header.text && /\{\{\s*\d+\s*\}\}/.test(header.text)) ||
      buttons.some((b) => b.type === 'URL' && /\{\{\s*\d+\s*\}\}/.test(b.url ?? '')),
    rejectedReason: t.rejected_reason && t.rejected_reason !== 'NONE' ? t.rejected_reason : null,
  }
}
