import { z } from 'zod'

/** Corpo do webhook do Asaas: { id, event, dateCreated, payment?: {...} }. Campos novos são tolerados. */
const webhookSchema = z.object({
  id: z.string().min(1).max(200),
  event: z.string().min(1).max(100),
  payment: z.looseObject({ id: z.string().min(1).max(100) }).optional(),
})

export type AsaasWebhook = { id: string; event: string; payment: Record<string, unknown> | null }

export function parseAsaasWebhook(body: unknown): AsaasWebhook | null {
  const r = webhookSchema.safeParse(body)
  if (!r.success) return null
  return { id: r.data.id, event: r.data.event, payment: r.data.payment ?? null }
}
