# Roda Trampo — landing page comercial

Site estático independente do aplicativo Next.js. A página usa painel ilustrativo com dados fictícios.

## Deploy automático no Cloudflare Workers

Crie um novo Worker `rodatrampo-landing` conectado ao repositório `Yuri-M1/vetta_locacoes`, branch `main`; não altere o Worker existente `vetta-locacoes`.

- Root directory: `landing` (o Wrangler da landing tem o nome correto do segundo Worker).
- Build command: vazio (HTML/CSS/JS estáticos).
- Deploy command: `node deploy.mjs` (copia exclusivamente a configuração e os arquivos estáticos para uma pasta temporária, fora do monorepositório; evita que o Wrangler delegue ao OpenNext).
- Build watch paths: inclua `landing/**` para evitar deploy da landing em alterações do sistema.
- Domínio personalizado: `landing.rodatrampo.com` (o Wrangler declara o domínio; Cloudflare configura DNS quando vincula o hostname ao Worker).

Não configure CNAME para outro provedor. Não altere rodatrampo.com nem seus registros atuais.

## Configuração

Edite `public/config.js`: preço provisório, URL de cadastro e WhatsApp comercial. O login aponta para o sistema. A entrada de novos usuários e o teste gratuito direcionam para `https://rodatrampo.com/cadastro` (cria a locadora com 7 dias grátis). O preço por veículo exibido deve bater com o configurado no painel da plataforma (`/admin/configuracoes`). O WhatsApp permanece disponível para suporte. Se `signupUrl` estiver vazia, o CTA de teste utiliza o WhatsApp quando configurado.

### Manual do Pequeno Locador

- `manualPurchaseUrl`: checkout da Hotmart para compra avulsa; não é necessário cadastrar-se na plataforma para comprar.
- `manualClaimUrl`: WhatsApp com mensagem de resgate do manual. O cliente inicia o teste pelo cadastro e solicita o material, informando o e-mail da conta. O suporte deve verificar a ativação e enviar o PDF sem custo adicional. A landing não automatiza a entrega e não disponibiliza o PDF integral publicamente.
- A capa em `public/assets/manual-cover.webp` é a capa da edição aprovada (36 páginas, 16 capítulos); atualize a imagem e o texto quando houver nova edição.

Validação sem publicar: `node landing/deploy.mjs --dry-run` na raiz do repositório. Deploy manual autenticado: `node landing/deploy.mjs`. Não execute o Wrangler diretamente da raiz para publicar a landing.
