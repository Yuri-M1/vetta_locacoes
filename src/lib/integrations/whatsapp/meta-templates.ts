import 'server-only'
import { WhatsappError } from './types'
import { buildTemplateComponents, readTemplateComponents } from './template-components'

/** Modelo de mensagem como está na conta do WhatsApp Business (WABA) da Meta. */
export type MetaTemplate = {
  id: string
  name: string
  language: string
  /** APPROVED, PENDING, REJECTED, PAUSED, DISABLED, IN_APPEAL... */
  status: string
  category: string
  body: string
  /** TEXT, DOCUMENT, IMAGE, VIDEO, LOCATION ou null (sem cabeçalho). */
  headerFormat: string | null
  /** Cabeçalho de texto com variável ou botão com URL variável (fora o do Pix): pedem parâmetros que Mensagens não envia. */
  needsExtraParams: boolean
  /** Tem o botão "Copiar código Pix" criado pelo sistema (link .../pix/{{1}}). */
  pixButton: boolean
  rejectedReason: string | null
}

export type MetaTemplatesConfig = { accessToken: string; wabaId: string; apiVersion: string }

export type NewMetaTemplate = {
  name: string
  language: string
  category: 'UTILITY' | 'MARKETING'
  body: string
  /** Um exemplo por variável do corpo ({{1}}, {{2}}...), exigido pela Meta na análise. */
  examples: string[]
  /** Inclui o botão "Copiar código Pix" (modelos que usam o campo pix.copia_cola). */
  pixButton?: boolean
}

type GraphComponent = { type?: string; format?: string; text?: string; buttons?: { type?: string; url?: string }[] }
type GraphTemplate = {
  id?: string
  name?: string
  language?: string
  status?: string
  category?: string
  rejected_reason?: string
  components?: GraphComponent[]
}
type GraphError = { error?: { message?: string; code?: number; error_user_title?: string; error_user_msg?: string } }

const TIMEOUT_MS = 20_000
const FIELDS = 'id,name,language,status,category,rejected_reason,components'

/** Consulta e cria modelos de mensagem na WABA (permissão whatsapp_business_management). */
export class MetaTemplates {
  constructor(private readonly config: MetaTemplatesConfig, private readonly fetchImpl: typeof fetch = fetch) {}

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const url = path.startsWith('https://') ? path : `https://graph.facebook.com/${this.config.apiVersion}/${this.config.wabaId}/${path}`
    let res: Response
    try {
      res = await this.fetchImpl(url, {
        ...init,
        headers: { Authorization: `Bearer ${this.config.accessToken}`, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      })
    } catch (e) {
      throw new WhatsappError('Não foi possível consultar a Meta. Tente novamente em instantes.', e instanceof Error ? e.message : String(e))
    }
    const body = (await res.json().catch(() => ({}))) as T & GraphError
    if (!res.ok || body.error) {
      const err = body.error
      const metaText = err?.error_user_msg || err?.message || `HTTP ${res.status}`
      const detail = [err?.code && `código ${err.code}`, err?.error_user_title, metaText].filter(Boolean).join(' · ')
      throw new WhatsappError(
        err?.code === 190 ? 'Token do WhatsApp inválido ou expirado. Atualize WHATSAPP_ACCESS_TOKEN.' : `A Meta recusou o pedido: ${metaText}`,
        detail,
      )
    }
    return body
  }

  /** Todos os modelos da conta (segue a paginação até 500 modelos). */
  async list(): Promise<MetaTemplate[]> {
    const out: MetaTemplate[] = []
    let next: string | undefined = `message_templates?fields=${FIELDS}&limit=100`
    for (let page = 0; next && page < 5; page++) {
      const r: { data?: GraphTemplate[]; paging?: { next?: string } } = await this.call(next)
      out.push(...(r.data ?? []).map(toMetaTemplate))
      next = r.paging?.next
    }
    return out
  }

  /** O modelo com este nome e idioma, ou null se não existir na conta. */
  async find(name: string, language: string): Promise<MetaTemplate | null> {
    // O filtro "name" da Meta também traz nomes parecidos: confere o nome exato e o idioma.
    const r = await this.call<{ data?: GraphTemplate[] }>(`message_templates?fields=${FIELDS}&name=${encodeURIComponent(name)}&limit=100`)
    return (r.data ?? []).map(toMetaTemplate).find((t) => t.name === name && t.language === language) ?? null
  }

  /** Envia um modelo novo (corpo e, com o Pix, o botão de link) para a análise da Meta. */
  async create(t: NewMetaTemplate): Promise<{ id: string; status: string }> {
    const r = await this.call<{ id?: string; status?: string }>('message_templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: t.name, language: t.language, category: t.category, components: buildTemplateComponents(t) }),
    })
    if (!r.id) throw new WhatsappError('A Meta não confirmou o cadastro do modelo.')
    return { id: r.id, status: r.status ?? 'PENDING' }
  }

  /** Altera um modelo existente (aprovado, rejeitado ou pausado): volta para a análise da Meta. */
  async update(id: string, t: NewMetaTemplate): Promise<void> {
    await this.call<{ success?: boolean }>(`https://graph.facebook.com/${this.config.apiVersion}/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: t.category, components: buildTemplateComponents(t) }),
    })
  }
}

function toMetaTemplate(t: GraphTemplate): MetaTemplate {
  return {
    id: t.id ?? '',
    name: t.name ?? '',
    language: t.language ?? '',
    status: t.status ?? '',
    category: t.category ?? '',
    ...readTemplateComponents(t.components),
    rejectedReason: t.rejected_reason && t.rejected_reason !== 'NONE' ? t.rejected_reason : null,
  }
}
