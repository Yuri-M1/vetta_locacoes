import type { z } from 'zod'

/** Resultado padrão das Server Actions. */
export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> }

export function validationError(error: z.ZodError): ActionResult<never> {
  const fieldErrors: Record<string, string[]> = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_'
    ;(fieldErrors[key] ??= []).push(issue.message)
  }
  return { ok: false, error: 'Revise os campos destacados.', fieldErrors }
}

/** Traduz erros do PostgREST/Postgres para mensagens ao usuário, sem vazar detalhes internos. */
export function dbError(error: { code?: string; message?: string } | null, fallback = 'Não foi possível salvar. Tente novamente.'): ActionResult<never> {
  if (!error) return { ok: false, error: fallback }
  switch (error.code) {
    case '42501':
      return { ok: false, error: error.message?.startsWith('Somente') ? error.message : 'Você não tem permissão para esta operação.' }
    case 'P0001':
      return { ok: false, error: error.message ?? fallback }
    case '23505':
      return { ok: false, error: 'Já existe um registro com estes dados.' }
    case '23514':
      // Mensagens das nossas validações (triggers) são exibidas; as internas do Postgres, não.
      return { ok: false, error: error.message && !/^new row|violates/i.test(error.message) ? error.message : 'Algum valor informado é inválido.' }
    case '22023':
    case 'P0002':
      return { ok: false, error: error.message ?? fallback }
    case '23503':
      return { ok: false, error: 'Registro relacionado não encontrado ou em uso.' }
    default:
      console.error('[db]', error)
      return { ok: false, error: fallback }
  }
}

/**
 * Converte violação de unicidade (23505) em erro de campo, a partir do nome do índice.
 * Ex.: uniqueViolation(error, { drivers_cpf_key: ['cpf', 'CPF já cadastrado.'] })
 */
export function uniqueViolation(
  error: { code?: string; message?: string; details?: string } | null,
  map: Record<string, [field: string, message: string]>,
): ActionResult<never> | null {
  if (error?.code !== '23505') return null
  const text = `${error.message ?? ''} ${error.details ?? ''}`
  for (const [constraint, [field, message]] of Object.entries(map)) {
    if (text.includes(constraint)) return { ok: false, error: message, fieldErrors: { [field]: [message] } }
  }
  return null
}
