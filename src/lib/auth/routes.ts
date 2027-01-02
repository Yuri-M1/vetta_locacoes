/**
 * Rotas acessíveis sem sessão (a própria rota e suas subrotas).
 * /integracoes recebe chamadas de servidores (webhook da Meta, agendador do banco) e valida cada uma por assinatura/segredo.
 * A página inicial (/) é a apresentação do Rodatrampo; /cadastro abre o teste gratuito.
 * /cadastro-motorista/{código} é o formulário do motorista interessado (botão "Cadastre-se" do anúncio;
 * o subdomínio cadastromotorista.rodatrampo.com/{código} é reescrito para cá pelo proxy).
 * /pix/{id} mostra o Pix copia e cola de uma cobrança (link do botão do WhatsApp; sem dados pessoais, expira em 30 dias).
 */
const PUBLIC_ROUTES = [
  '/login', '/recuperar-senha', '/auth', '/offline', '/manifest.webmanifest', '/marca', '/integracoes',
  '/cadastro', '/cadastro-motorista', '/termos', '/privacidade', '/pix',
]

export function isPublicPath(pathname: string) {
  if (pathname === '/') return true
  return PUBLIC_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))
}
