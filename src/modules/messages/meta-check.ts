import type { Tone } from '@/lib/labels'
import { MESSAGE_VARIABLES, isMessageVariable } from './variables'

/** O mínimo do modelo da Meta que a conferência usa (ver MetaTemplate). */
export type MetaTemplateInfo = {
  status: string
  body: string
  headerFormat: string | null
  needsExtraParams: boolean
  pixButton: boolean
  rejectedReason: string | null
}

/** Texto comparável: placeholders sem espaços internos e qualquer sequência de espaços/quebras vira um espaço. */
export function normalizeTemplateBody(body: string): string {
  return body.replace(/\{\{\s*(\d+)\s*\}\}/g, '{{$1}}').replace(/\s+/g, ' ').trim()
}

/** Modelo da Meta que Mensagens não consegue usar de jeito nenhum (não adianta reenviar o texto). */
export function metaTemplateUnusable(meta: MetaTemplateInfo): string | null {
  if (meta.headerFormat && meta.headerFormat !== 'TEXT') {
    return 'Este modelo da Meta tem cabeçalho de mídia (documento, imagem ou vídeo) e não pode ser usado em Mensagens.'
  }
  if (meta.needsExtraParams) {
    return 'Este modelo da Meta tem variável no cabeçalho ou em botão de link, o que Mensagens não preenche. Use um modelo só com variáveis no texto.'
  }
  return null
}

/** Diferença entre o modelo do sistema e o da Meta (texto ou botão do Pix), ou null se conferem. */
export function metaTemplateDifference(localBody: string, localPix: boolean, meta: MetaTemplateInfo): string | null {
  if (normalizeTemplateBody(localBody) !== normalizeTemplateBody(meta.body)) {
    return `O texto não confere com o modelo cadastrado na Meta. Texto na Meta: “${meta.body}”`
  }
  if (localPix && !meta.pixButton) return 'O modelo na Meta não tem o botão “Copiar código Pix” que o campo Pix exige.'
  if (!localPix && meta.pixButton) return 'O modelo na Meta tem o botão “Copiar código Pix”, mas o texto no sistema não usa o campo Pix.'
  return null
}

/** Motivo para não usar o modelo da Meta como está cadastrado no sistema, ou null se confere. */
export function metaTemplateProblem(localBody: string, meta: MetaTemplateInfo, localPix = false): string | null {
  return metaTemplateUnusable(meta) ?? metaTemplateDifference(localBody, localPix, meta)
}

/** Rótulo do status do modelo na Meta e se ele já pode ser enviado. */
export function metaStatusInfo(status: string | null): { label: string; tone: Tone; usable: boolean } {
  switch (status) {
    case 'APPROVED':
      return { label: 'Aprovado na Meta', tone: 'positive', usable: true }
    case 'PENDING':
    case 'IN_APPEAL':
      return { label: 'Aguardando aprovação da Meta', tone: 'warning', usable: false }
    case 'REJECTED':
      return { label: 'Rejeitado pela Meta', tone: 'negative', usable: false }
    case 'PAUSED':
      return { label: 'Pausado pela Meta', tone: 'negative', usable: false }
    case 'DISABLED':
    case 'DELETED':
    case 'LIMIT_EXCEEDED':
      return { label: 'Desativado pela Meta', tone: 'negative', usable: false }
    case null:
      return { label: 'Não existe na Meta', tone: 'negative', usable: false }
    default:
      return { label: `Meta: ${status}`, tone: 'neutral', usable: false }
  }
}

/** Exemplos exigidos pela Meta na análise do modelo, um por variável ({{1}}, {{2}}...). */
export function templateExamples(variables: readonly string[]): string[] {
  return variables.map((v) => (v === 'livre' || !isMessageVariable(v) ? 'texto de exemplo' : MESSAGE_VARIABLES[v].example))
}

export const META_CATEGORY = { utilidade: 'UTILITY', marketing: 'MARKETING' } as const
