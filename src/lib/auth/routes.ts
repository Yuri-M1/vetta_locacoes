/**
 * Rotas acessíveis sem sessão (a própria rota e suas subrotas).
 * /integracoes recebe chamadas de servidores (webhook da Meta, agendador do banco) e valida cada uma por assinatura/segredo.
 */
const PUBLIC_ROUTES = ['/login', '/recuperar-senha', '/auth', '/offline', '/manifest.webmanifest', '/marca', '/integracoes']

export function isPublicPath(pathname: string) {
  return PUBLIC_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))
}
