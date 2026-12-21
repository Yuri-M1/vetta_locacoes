import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import type { ActionResult } from '@/lib/actions'

/** Aplica os erros de campo retornados por uma Server Action ao formulário. */
export function applyFieldErrors<T extends FieldValues>(result: ActionResult<unknown>, setError: UseFormSetError<T>) {
  if (result.ok || !result.fieldErrors) return
  for (const [field, messages] of Object.entries(result.fieldErrors)) {
    if (messages?.length) setError(field as Path<T>, { type: 'server', message: messages[0] })
  }
}
