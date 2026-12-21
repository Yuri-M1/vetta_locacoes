import { createClient } from '@supabase/supabase-js'
import { publicEnv } from '@/lib/env'
import { pdfLogo } from '@/lib/pdf-logo'
import type { Database } from '@/types/database'

// Logomarca do locador para os e-mails do Supabase Auth (convite e redefinição de senha):
// os modelos apontam para {{ .SiteURL }}/marca/logo, então trocar o logotipo em
// Configurações > Empresa muda os próximos e-mails sem mexer no painel do Supabase.
// Rota pública: só entrega a imagem do bucket público `branding` (ou o logotipo padrão).
export const dynamic = 'force-dynamic'

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' }
const CACHE = 'public, max-age=3600, stale-while-revalidate=86400'

function fallback() {
  return new Response(new Uint8Array(pdfLogo()), { headers: { 'Content-Type': 'image/png', 'Cache-Control': CACHE } })
}

export async function GET() {
  try {
    const supabase = createClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: path } = await supabase.rpc('brand_logo_path')
    const ext = typeof path === 'string' ? /^logo\/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|svg)$/.exec(path)?.[1] : undefined
    if (!path || !ext) return fallback()
    const image = await fetch(supabase.storage.from('branding').getPublicUrl(path).data.publicUrl)
    if (!image.ok) return fallback()
    return new Response(await image.arrayBuffer(), {
      headers: {
        'Content-Type': TYPES[ext],
        'Cache-Control': CACHE,
        'X-Content-Type-Options': 'nosniff',
        // Um SVG aberto direto no navegador não executa script nem carrega nada externo.
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    })
  } catch {
    return fallback()
  }
}
