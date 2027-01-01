import 'server-only'

/**
 * Publicação de imagem no feed do Instagram @rodatrampo pela Graph API (Content Publishing).
 * Somente servidor: o token nunca vai para o navegador nem para o banco. Sem configuração
 * nada é publicado nem simulado.
 *
 * Fluxo oficial: (1) POST /{ig-user-id}/media com image_url (JPEG público) e caption → contêiner;
 * (2) aguarda o contêiner ficar FINISHED; (3) POST /{ig-user-id}/media_publish → id da mídia;
 * (4) GET /{media-id}?fields=permalink.
 */

const TIMEOUT_MS = 20_000
const env = (name: string) => process.env[name]?.trim() || ''

export type InstagramConfig = {
  accessToken: string
  userId: string
  /** graph.facebook.com (token de usuário do sistema da Meta) ou graph.instagram.com (login do Instagram). */
  host: string
  apiVersion: string
}

export function instagramConfig(): InstagramConfig | null {
  const accessToken = env('INSTAGRAM_ACCESS_TOKEN')
  const userId = env('INSTAGRAM_USER_ID')
  if (!accessToken || !/^[0-9]{5,30}$/.test(userId)) return null
  const host = env('INSTAGRAM_GRAPH_HOST') || 'graph.facebook.com'
  if (!/^graph\.(facebook|instagram)\.com$/.test(host)) return null
  return { accessToken, userId, host, apiVersion: env('INSTAGRAM_API_VERSION') || 'v23.0' }
}

export class InstagramError extends Error {
  constructor(message: string, readonly code?: number) {
    super(message)
    this.name = 'InstagramError'
  }
}

type GraphError = { error?: { message?: string; code?: number; error_subcode?: number; error_user_msg?: string; error_user_title?: string } }

/** Mensagem da Graph API em português quando conhecida; nunca inclui o token. */
export function graphErrorMessage(body: GraphError, status: number): string {
  const e = body.error
  if (!e) return `Instagram respondeu ${status}.`
  switch (e.code) {
    case 190:
      return 'Token do Instagram inválido ou expirado (INSTAGRAM_ACCESS_TOKEN).'
    case 10:
    case 200:
      return 'O token não tem permissão para publicar (instagram_content_publish).'
    case 4:
    case 9:
    case 32:
    case 613:
      return 'Limite de publicações do Instagram atingido. Tente mais tarde.'
    case 36003:
      return 'Proporção da imagem não aceita pelo Instagram.'
    case 9004:
      return 'O Instagram não conseguiu baixar a imagem. Tente novamente.'
  }
  const text = (e.error_user_msg || e.message || `Instagram respondeu ${status}.`).replace(/access_token=[^&\s]+/g, 'access_token=…')
  return text.slice(0, 300)
}

export class InstagramClient {
  constructor(
    private readonly config: InstagramConfig,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  private url(path: string) {
    return `https://${this.config.host}/${this.config.apiVersion}/${path}`
  }

  private async call<T>(method: 'GET' | 'POST', path: string, params: Record<string, string> = {}): Promise<T> {
    const query = new URLSearchParams(params)
    const url = method === 'GET' ? `${this.url(path)}${query.size ? `?${query}` : ''}` : this.url(path)
    let res: Response
    try {
      res = await this.fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.config.accessToken}`,
          ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        },
        body: method === 'POST' ? query.toString() : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      })
    } catch {
      throw new InstagramError('Sem resposta do Instagram. Tente novamente.')
    }
    const body = (await res.json().catch(() => ({}))) as T & GraphError
    if (!res.ok || body.error) throw new InstagramError(graphErrorMessage(body, res.status), body.error?.code)
    return body
  }

  /** Publica uma imagem JPEG (URL pública) com legenda. Devolve o id e o link da publicação. */
  async publishImage({ imageUrl, caption }: { imageUrl: string; caption: string }): Promise<{ mediaId: string; permalink: string | null }> {
    const { userId } = this.config
    const container = await this.call<{ id?: string }>('POST', `${userId}/media`, { image_url: imageUrl, caption })
    if (!container.id) throw new InstagramError('O Instagram não devolveu o contêiner da publicação.')

    // Imagem costuma ficar pronta na hora; espera até ~15 s.
    for (let attempt = 0; attempt < 8; attempt++) {
      const s = await this.call<{ status_code?: string; status?: string }>('GET', container.id, { fields: 'status_code,status' })
      if (s.status_code === 'FINISHED' || s.status_code === 'PUBLISHED') break
      if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') {
        throw new InstagramError(`O Instagram recusou a imagem${s.status ? `: ${s.status.slice(0, 200)}` : '.'}`)
      }
      if (attempt === 7) throw new InstagramError('O Instagram ainda está processando a imagem. Tente publicar de novo em instantes.')
      await this.wait(attempt < 2 ? 1000 : 2000)
    }

    const published = await this.call<{ id?: string }>('POST', `${userId}/media_publish`, { creation_id: container.id })
    if (!published.id) throw new InstagramError('O Instagram não devolveu o id da publicação.')

    let permalink: string | null = null
    try {
      const media = await this.call<{ permalink?: string }>('GET', published.id, { fields: 'permalink' })
      permalink = media.permalink?.startsWith('https://') ? media.permalink : null
    } catch {
      // Publicado; o link é só conveniência.
    }
    return { mediaId: published.id, permalink }
  }
}
