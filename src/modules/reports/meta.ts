import 'server-only'
import { format } from 'date-fns'
import { TZDate } from '@date-fns/tz'
import { createClient } from '@/lib/supabase/server'
import { TIMEZONE } from '@/lib/br/date'

/** Nome da empresa (Configurações) e carimbo de geração para relatórios e recibos. */
export async function documentMeta(generatedBy: string) {
  const supabase = await createClient()
  const { data } = await supabase.from('company_settings').select('trade_name, legal_name').eq('id', 1).maybeSingle()
  return {
    company: data?.trade_name || data?.legal_name || 'Vetta Locações',
    generatedAt: format(TZDate.tz(TIMEZONE), "dd/MM/yyyy 'às' HH:mm"),
    generatedBy,
  }
}
