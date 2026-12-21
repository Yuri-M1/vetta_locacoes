import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { publicEnv } from '@/lib/env'
import { serverEnv } from '@/lib/env.server'
import type { Database } from '@/types/database'

/**
 * Cliente com a service role: IGNORA RLS. Use somente no servidor, apenas para
 * operações administrativas do Auth (criar/convidar/bloquear usuários) e
 * sempre depois de verificar o papel do usuário que fez a requisição.
 */
export function createAdminClient() {
  return createClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, serverEnv().SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}
