import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'
import { driverSignupHost, isPublicCode } from '@/modules/driver-leads/links'
import { LANDING_URL } from '@/lib/site'

const SIGNUP_HOST = driverSignupHost()

export async function proxy(request: NextRequest) {
  const host = request.headers.get('host')?.toLowerCase()
  if (SIGNUP_HOST && host === SIGNUP_HOST) return driverSignupRouting(request)
  return updateSession(request)
}

/**
 * Subdomínio do cadastro do motorista interessado (sem sessão): /{código} mostra o formulário do
 * anúncio; as Server Actions do formulário chegam pelo mesmo endereço. O resto vai para o site.
 */
function driverSignupRouting(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (pathname.startsWith('/cadastro-motorista/')) return NextResponse.next()
  const code = pathname.slice(1)
  if (isPublicCode(code)) {
    const url = request.nextUrl.clone()
    url.pathname = `/cadastro-motorista/${code.toLowerCase()}`
    return NextResponse.rewrite(url)
  }
  return NextResponse.redirect(LANDING_URL)
}

export const config = {
  matcher: [
    // Ignora arquivos estáticos, imagens, ícones e o service worker.
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|brand/|icons/|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)',
  ],
}
