/** Rotas acessíveis sem sessão (a própria rota e suas subrotas). */
const PUBLIC_ROUTES = ['/login', '/recuperar-senha', '/auth', '/offline', '/manifest.webmanifest', '/marca']

export function isPublicPath(pathname: string) {
  return PUBLIC_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))
}
