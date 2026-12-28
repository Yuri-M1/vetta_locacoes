/**
 * Campos que um modelo de mensagem pode usar. A lista e os valores oficiais ficam no banco
 * (private.message_variable_keys / private.message_values); aqui só rótulos e exemplos para a interface.
 */
export const MESSAGE_VARIABLES = {
  livre: { label: 'Texto livre (escrito em cada disparo)', example: 'texto do disparo' },
  'motorista.nome': { label: 'Nome completo do motorista', example: 'Ana Souza Lima' },
  'motorista.primeiro_nome': { label: 'Primeiro nome do motorista', example: 'Ana' },
  'empresa.nome': { label: 'Nome da empresa', example: 'Locadora Exemplo' },
  'locacao.numero': { label: 'Número da locação em andamento', example: 'LOC-000012' },
  'veiculo.placa': { label: 'Placa do veículo locado', example: 'ABC1D23' },
  'parcela.proximo_vencimento': { label: 'Vencimento da próxima parcela', example: '05/01/2027' },
  'parcela.proximo_valor': { label: 'Valor da próxima parcela', example: 'R$ 650,00' },
  'divida.total_vencido': { label: 'Total vencido em aberto', example: 'R$ 1.300,00' },
  'divida.parcelas_vencidas': { label: 'Quantidade de parcelas vencidas', example: '2' },
  'parcela.numero': { label: 'Número da parcela da mensagem', example: '3' },
  'parcela.valor': { label: 'Valor em aberto da parcela da mensagem', example: 'R$ 650,00' },
  'parcela.vencimento': { label: 'Vencimento da parcela da mensagem', example: '05/01/2027' },
  'parcela.valor_atualizado': { label: 'Valor atualizado com multa e juros do contrato', example: 'R$ 719,50' },
  'pix.copia_cola': {
    label: 'Pix copia e cola da locadora (com o valor da parcela)',
    example: '00020126580014br.gov.bcb.pix01363f2504e0-4f89-41d3-9a0c-0305e82c33015204000053039865406650.005802BR5916LOCADORA EXEMPLO6009SAO PAULO62170513RT000012P00036304856B',
  },
} as const

/** Campo do Pix copia e cola: o modelo que o usa ganha o botão "Copiar código Pix". */
export const PIX_VARIABLE = 'pix.copia_cola'

export function usesPixButton(variables: readonly string[]): boolean {
  return variables.includes(PIX_VARIABLE)
}

export type MessageVariable = keyof typeof MESSAGE_VARIABLES
export const MESSAGE_VARIABLE_KEYS = Object.keys(MESSAGE_VARIABLES) as [MessageVariable, ...MessageVariable[]]

export function isMessageVariable(value: unknown): value is MessageVariable {
  return typeof value === 'string' && Object.hasOwn(MESSAGE_VARIABLES, value)
}

const PLACEHOLDER = /\{\{\s*(\d+)\s*\}\}/g

/** Números das variáveis usadas no texto do modelo ({{1}}, {{2}}...), sem repetição e em ordem. */
export function placeholderNumbers(body: string): number[] {
  const found = new Set<number>()
  for (const m of body.matchAll(PLACEHOLDER)) found.add(Number(m[1]))
  return [...found].sort((a, b) => a - b)
}

/** Mesma regra do banco: variáveis em sequência a partir de {{1}} e uma origem para cada uma. */
export function templateBodyProblem(body: string, variables: readonly string[]): string | null {
  const nums = placeholderNumbers(body)
  if (nums.some((n, i) => n !== i + 1)) return 'As variáveis do modelo precisam ser numeradas em sequência: {{1}}, {{2}}...'
  if (variables.length !== nums.length) {
    return nums.length
      ? `Informe a origem de cada variável do modelo ({{1}} a {{${nums.length}}}).`
      : 'O texto não usa variáveis: remova as origens informadas.'
  }
  if (variables.some((v) => !isMessageVariable(v))) return 'Campo de modelo inválido. Use apenas os campos da lista.'
  return null
}

/** Substitui {{n}} pelo valor n (1-based). Valores ausentes ficam como estão, para a prévia mostrar o que falta. */
export function renderMessage(body: string, values: readonly (string | undefined)[]): string {
  return body.replace(PLACEHOLDER, (all, n: string) => values[Number(n) - 1] ?? all)
}

/** Prévia com valores de exemplo; textos livres informados em `fixed` (chave = número da variável). */
export function previewMessage(body: string, variables: readonly string[], fixed: Record<string, string> = {}): string {
  return renderMessage(
    body,
    variables.map((v, i) => (v === 'livre' ? fixed[String(i + 1)]?.trim() || `[texto ${i + 1}]` : isMessageVariable(v) ? MESSAGE_VARIABLES[v].example : undefined)),
  )
}

/** Variáveis do modelo que pedem texto livre a cada disparo (números 1-based). */
export function freeVariableNumbers(variables: readonly string[]): number[] {
  return variables.flatMap((v, i) => (v === 'livre' ? [i + 1] : []))
}

/** Lê o jsonb `variables` do banco com segurança. */
export function asVariables(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

/** Palavras que, respondidas pelo motorista, registram o pedido para não receber mensagens (mesma lista do banco). */
export const OPT_OUT_WORDS = ['sair', 'parar', 'pare', 'stop', 'cancelar'] as const
