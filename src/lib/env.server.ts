import 'server-only'
import { z } from 'zod'

/** Variáveis exclusivas do servidor. Nunca importe este arquivo em componentes client. */
const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY ausente'),
})

let cached: z.infer<typeof serverSchema> | null = null

export function serverEnv() {
  cached ??= serverSchema.parse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  })
  return cached
}
