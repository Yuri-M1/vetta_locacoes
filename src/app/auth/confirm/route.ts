import type { EmailOtpType } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/schemas/auth'

const OTP_TYPES: EmailOtpType[] = ['recovery', 'invite', 'email', 'email_change', 'magiclink', 'signup']

/**
 * Destino dos links enviados por e-mail (recuperação de senha e convite).
 * Aceita o fluxo token_hash (templates em supabase/templates) e o fluxo PKCE (?code=).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const code = searchParams.get('code')
  const next = safeNextPath(searchParams.get('next'))

  const supabase = await createClient()
  let ok = false

  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
    ok = !error
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    ok = !error
  }

  const url = request.nextUrl.clone()
  url.search = ''
  if (ok) {
    url.pathname = next
  } else {
    url.pathname = '/recuperar-senha'
    url.searchParams.set('erro', 'link-invalido')
  }
  return NextResponse.redirect(url)
}
