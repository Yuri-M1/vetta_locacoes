/**
 * Componentes dos modelos do WhatsApp (mesmo formato na Meta e na API de modelos da Vonage):
 * corpo com exemplos e, para modelos com o Pix copia e cola, o botão de link "Copiar código Pix",
 * que abre {site}/pix/{id da mensagem}.
 */

export const PIX_BUTTON_TEXT = 'Copiar código Pix'

/** Endereço público usado no botão do Pix (fixo no modelo aprovado pela Meta). */
export function pixLinkBase(): string {
  return (process.env.PIX_LINK_BASE_URL?.trim() || 'https://rodatrampo.com').replace(/\/+$/, '')
}

export function pixButtonUrl(base = pixLinkBase()): string {
  return `${base}/pix/{{1}}`
}

/** Botão de link do Pix criado pelo sistema: .../pix/{{1}}. */
export function isPixButtonUrl(url: string | undefined): boolean {
  return /^https:\/\/[^/]+\/pix\/\{\{\s*1\s*\}\}$/.test(url ?? '')
}

export type TemplateDraft = {
  body: string
  /** Um exemplo por variável do corpo ({{1}}, {{2}}...), exigido pela Meta na análise. */
  examples: string[]
  /** Inclui o botão "Copiar código Pix". */
  pixButton?: boolean
}

type Component = Record<string, unknown>

export function buildTemplateComponents(t: TemplateDraft, base = pixLinkBase()): Component[] {
  const body: Component = { type: 'BODY', text: t.body }
  if (t.examples.length) body.example = { body_text: [t.examples] }
  if (!t.pixButton) return [body]
  return [
    body,
    {
      type: 'BUTTONS',
      buttons: [{ type: 'URL', text: PIX_BUTTON_TEXT, url: pixButtonUrl(base), example: [`${base}/pix/3f2504e0-4f89-41d3-9a0c-0305e82c3301`] }],
    },
  ]
}

type RemoteComponent = { type?: string; format?: string; text?: string; buttons?: { type?: string; url?: string }[] }

/** O que o sistema precisa saber dos componentes de um modelo da conta. */
export function readTemplateComponents(components: RemoteComponent[] = []) {
  const type = (c: RemoteComponent) => (c.type ?? '').toUpperCase()
  const header = components.find((c) => type(c) === 'HEADER')
  const buttons = components.find((c) => type(c) === 'BUTTONS')?.buttons ?? []
  const variableUrl = (b: { type?: string; url?: string }) => (b.type ?? '').toUpperCase() === 'URL' && /\{\{\s*\d+\s*\}\}/.test(b.url ?? '')
  const pixButtons = buttons.filter((b) => variableUrl(b) && isPixButtonUrl(b.url))
  return {
    body: components.find((c) => type(c) === 'BODY')?.text ?? '',
    headerFormat: header?.format ?? null,
    // O envio preenche o botão de índice 0: o do Pix precisa ser o primeiro.
    pixButton: pixButtons.length === 1 && buttons[0] === pixButtons[0],
    needsExtraParams:
      Boolean(header?.format === 'TEXT' && header.text && /\{\{\s*\d+\s*\}\}/.test(header.text)) ||
      buttons.filter(variableUrl).length > pixButtons.length ||
      pixButtons.length > 1,
  }
}
