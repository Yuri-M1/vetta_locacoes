import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { publicEnv } from '@/lib/env'
import { isPublicPath } from '@/lib/auth/routes'


/**
 * Renova a sessão do Supabase a cada requisição e faz a checagem otimista de
 * autenticação. A autorização definitiva acontece nas páginas (requireProfile /
 * requireRole) e no banco (RLS).
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value)
          response = NextResponse.next({ request })
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options)
        },
      },
    },
  )

  // Não coloque código entre a criação do cliente e getClaims(): ele renova o token.
  const { data } = await supabase.auth.getClaims()
  const isAuthenticated = Boolean(data?.claims?.sub)
  const { pathname, search } = request.nextUrl

  // Link de e-mail recusado pelo Supabase (expirado ou já usado): ele volta para a Site URL com
  // ?error_code=…; em vez do painel ou do login, mostra a tela para pedir um novo link.
  const authError = request.nextUrl.searchParams.get('error_code')
  if (authError && (pathname === '/' || pathname === '/login')) {
    const url = request.nextUrl.clone()
    url.pathname = '/recuperar-senha'
    url.search = ''
    url.searchParams.set('erro', authError === 'otp_expired' ? 'link-expirado' : 'link-invalido')
    return redirectWithCookies(url, response)
  }

  if (!isAuthenticated && !isPublicPath(pathname)) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = ''
    if (pathname !== '/') url.searchParams.set('next', `${pathname}${search}`)
    return redirectWithCookies(url, response)
  }

  // Quem já entrou vai direto ao sistema (o painel decide: locadora, assinatura ou plataforma).
  if (isAuthenticated && (pathname === '/login' || pathname === '/cadastro')) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    url.search = ''
    return redirectWithCookies(url, response)
  }

  return response
}

function redirectWithCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url)
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie)
  return redirect
}
