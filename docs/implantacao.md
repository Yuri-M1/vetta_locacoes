# Implantação

## 1. Supabase em nuvem

1. Crie o projeto **vetta_locacoes** (região São Paulo, `sa-east-1`).
2. Vincule e aplique as migrations (sem o seed):
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
3. **Authentication > Sign In / Providers**: desative "Allow new users to sign up".
   Projetos novos vêm com o cadastro público **ligado** (o `config.jsonc` só vale para o ambiente
   local, a menos que se use `supabase config push`). Mesmo que fique ligado por engano, contas
   criadas sem papel definido pelo servidor nascem inativas (migration `20261221000200`).
4. **Authentication > URL Configuration**: Site URL = `https://rodatrampo.com`; Redirect URLs =
   `https://rodatrampo.com/**` e `https://www.rodatrampo.com/**`. **A Site URL é a base dos links
   dos e-mails**: se ficar `http://localhost:3000`, o link de redefinição de senha abre o localhost.
5. **Authentication > Emails**: modelos *Reset password* e *Invite user* com o HTML de
   `supabase/templates/recovery.html` e `invite.html` (assuntos em `supabase/config.jsonc`). Eles
   usam o visual do app e o link `{{ .SiteURL }}/auth/confirm?token_hash=…`, que funciona em
   qualquer navegador. Em projetos novos do plano Free o Supabase só deixa editar os modelos com
   **SMTP próprio** (*SMTP Settings*; o SMTP padrão também tem limite baixo de envios).

   Atalho para os passos 4 e 5 (muda só esses itens): crie um token em
   https://supabase.com/dashboard/account/tokens, ponha `SUPABASE_ACCESS_TOKEN=` no `.env.nuvem` e rode
   `node --env-file=.env.nuvem scripts/configurar-auth-nuvem.mjs` (mostra o que muda) e depois com
   `--aplicar`. Apague o token em seguida.
6. **Policies de senha**: mínimo 8, com maiúsculas, minúsculas e números.
7. Crie o primeiro administrador:
   ```bash
   node --env-file=.env.nuvem scripts/criar-admin.mjs --email voce@vetta... --nome "Seu Nome"
   ```

> As credenciais da nuvem ficam em `.env.nuvem` (fora do Git), usado só com `--env-file` nos
> scripts. Não use `.env.production` na pasta do projeto: o `next build`/`next start` e os testes
> E2E o carregariam automaticamente e poderiam gravar dados de teste na produção.
>
> O `supabase/seed.sql` e `scripts/criar-usuarios-demo.mjs` são exclusivos do ambiente local.
> O script de demonstração se recusa a rodar contra URLs que não sejam localhost.

### Multi-locadora (migration `20270106000100_multi_tenant.sql`)

A migration e o código precisam entrar no ar juntos (o código novo chama `my_subscription`, e o
antigo não envia `tenant_id` ao criar usuários). Ordem:

1. `npx supabase db push` (os dados existentes vão para a locadora legada Vetta Locações, dona
   yuri.yca@gmail.com, isenta de cobrança).
2. Push no `main` (publicação automática).
3. Administrador da plataforma:
   `node --env-file=.env.nuvem scripts/criar-admin-plataforma.mjs --email <e-mail do administrador> --nome "…"`
   (mostra uma senha temporária quando cria a conta; troque no primeiro acesso).
4. Opcional: segredo `SIGNUP_IP_SALT` no Worker (`npx wrangler secret put SIGNUP_IP_SALT`).
5. Preço por veículo, dias de teste, carência, instruções de pagamento e WhatsApp de contato em
   `/admin/configuracoes` (o preço deve bater com `landing/public/config.js`).

Novos administradores de uma locadora existente: `scripts/criar-admin.mjs --locadora <uuid>` (sem a
opção, vai para a locadora legada). Os e-mails do Auth usam `/marca/logo?t={{ .Data.tenant_id }}`.

### Cobrança automática pelo Asaas (migration `20270107000100_cobranca_asaas.sql`)

Sem configuração, nada muda: a locadora vê as instruções manuais e o adm registra os pagamentos.
Com o Asaas configurado:

- O administrador da locadora ativa a cobrança automática em `/assinatura` (nome, CPF/CNPJ, e-mail,
  celular). Os dados vão para o Asaas; o Rodatrampo guarda só o id do cliente (`cus_…`).
- O agendador do banco (pg_cron, a cada 4 h) chama `/integracoes/asaas/cobrancas` quando há
  locadoras com vencimento dentro da antecedência (`/admin/configuracoes`, padrão 7 dias). A fatura é
  uma cobrança avulsa (Pix, boleto ou cartão à escolha do cliente) com o valor calculado no banco
  (preço por veículo × veículos) e vence no último dia do teste ou no dia seguinte ao fim do período pago.
  Teste encerrado, atraso ou bloqueio: a fatura sai na hora, com vencimento hoje.
- O webhook `/integracoes/asaas/webhook` confirma o pagamento (`PAYMENT_RECEIVED`/`PAYMENT_CONFIRMED`),
  registra a mensalidade e libera o acesso. Estorno (`PAYMENT_REFUNDED`) desfaz o pagamento;
  contestação (chargeback) só sinaliza no painel. Cada evento é processado uma única vez.
- Pagamento registrado à mão no painel cancela no Asaas a fatura em aberto que ele cobre.

Passos (teste primeiro no sandbox: conta em https://sandbox.asaas.com):

1. `npx supabase db push`.
2. Gere `ASAAS_WEBHOOK_TOKEN` e `BILLING_CRON_SECRET` (`openssl rand -hex 32`) e publique os três
   segredos no Worker: `npx wrangler secret put ASAAS_API_KEY` (idem para os outros dois). Guarde-os
   também no `.env.nuvem`.
3. `node --env-file=.env.nuvem scripts/configurar-cobranca.mjs --webhook --email vettaglobal@gmail.com`
   (registra o gerador no Vault e cadastra o webhook no Asaas; o e-mail recebe avisos de falha).
4. Confira em `/admin/configuracoes` os três itens marcados.
5. Teste no sandbox: ative a cobrança numa locadora de teste, gere a fatura e use “Confirmar pagamento”
   no painel do sandbox. A locadora deve passar para “Em dia”.
6. Produção: troque `ASAAS_API_KEY` pela chave `$aact_prod_…` e rode o passo 3 de novo.

As notificações de cobrança (e-mail/SMS) são enviadas pelo Asaas e podem ter custo, conforme o seu plano.
Se a fila de webhooks for interrompida no Asaas (15 falhas seguidas), reative-a no painel do Asaas:
os eventos ficam guardados por 14 dias.

### E-mails pelo Resend (migration `20270109000100_emails_automaticos.sql`)

Todos os e-mails saem pelo Resend com o visual do Rodatrampo:

- **Convite e redefinição de senha** (Supabase Auth): modelos `supabase/templates/invite.html` e
  `recovery.html`, enviados pelo SMTP do Resend (`smtp.resend.com:465`, usuário `resend`, senha =
  chave). No plano Free do Supabase, modelos próprios só valem com SMTP próprio.
- **Automáticos para as locadoras** (para os administradores ativos da locadora; sem nenhum, para o
  e-mail do cadastro): boas-vindas após o cadastro, teste terminando em 3 dias, último dia de teste,
  teste encerrado, pagamento recebido (Asaas ou registrado no painel) e acesso bloqueado. Cada e-mail
  sai uma única vez (`tenant_emails`, único por locadora + tipo + referência), com até 3 tentativas e
  chave de idempotência no Resend. Lembretes só entre 8 h e 20 h (Brasília). Locadoras isentas só
  recebem as boas-vindas; suspensas não recebem nada.
- Boas-vindas e pagamento recebido saem na hora; o agendador do banco (pg_cron `rodatrampo-emails`,
  de hora em hora) chama `/integracoes/emails/processar` para os demais e para novas tentativas.

Passos:

1. No Resend, verifique o domínio `rodatrampo.com` (Domains: registros SPF/DKIM no DNS da Cloudflare)
   e crie uma chave do tipo *Sending access*. Guarde-a em `RESEND_API_KEY` no `.env.nuvem`.
2. `npx supabase db push`.
3. `npx wrangler secret put RESEND_API_KEY` (e, se quiser um segredo próprio, `EMAIL_CRON_SECRET`).
4. `node --env-file=.env.nuvem scripts/configurar-emails.mjs --site=https://rodatrampo.com`.
5. Convite e senha: com um token pessoal do Supabase (`sbp_…`, em https://supabase.com/dashboard/account/tokens)
   em `SUPABASE_ACCESS_TOKEN` no `.env.nuvem`, rode
   `node --env-file=.env.nuvem scripts/configurar-auth-nuvem.mjs` (mostra o que muda) e depois com
   `--aplicar`. O script configura o SMTP do Resend e envia os modelos e assuntos.
6. Teste: convide um usuário de teste e use “Esqueci minha senha”; confira no painel do Resend (Emails).

### Pix copia e cola e cobrança de parcela vencida (migration `20270110000100_cobranca_parcela_vencida.sql`)

- Modelos com o campo **Pix copia e cola** (`pix.copia_cola`) levam o código Pix estático da locadora
  (BR Code com a chave de Configurações > Empresa, valor e referência da parcela) no texto e o botão
  de link **Copiar código Pix**, que abre `https://rodatrampo.com/pix/{id da mensagem}` (página pública
  com o código e um botão que copia; expira em 30 dias). O endereço fica gravado no modelo aprovado
  pela Meta; para outro domínio, defina `PIX_LINK_BASE_URL` e salve de novo os modelos com Pix.
- **Mensagens > Cobrança automática** (administrador/gerente): escolhe o modelo (só campos do sistema),
  as horas depois da meia-noite que encerra o dia do vencimento (0 a 720) e liga/desliga. O agendador
  (o mesmo pg_cron da mensageria) envia **uma** mensagem por parcela que continue em aberto, com o
  valor atualizado (multa e juros do contrato da locação, que vêm dos padrões de Configurações > Empresa,
  respeitando a carência). Ao ligar, só parcelas com vencimento até 7 dias antes entram.
- Campos novos dos modelos: `parcela.numero`, `parcela.valor`, `parcela.vencimento`,
  `parcela.valor_atualizado` e `pix.copia_cola`. A Meta recusa texto que começa ou termina com variável.
- Salvar um modelo que já existe na Meta com texto ou botão diferentes envia a alteração para nova
  análise (modelo aprovado: até 10 alterações em 30 dias, uma por dia). Até a nova aprovação, os envios
  com esse modelo falham: altere fora do horário dos disparos.

Passos: `npx supabase db push`; publicar a aplicação; cadastrar a chave Pix em Configurações > Empresa;
em Mensagens > Modelos, salvar os modelos com o campo Pix (vão para aprovação com o botão); depois da
aprovação, ligar a cobrança em Mensagens > Cobrança automática.

### Recebimentos pelo Asaas da locadora (migration `20270111000100_asaas_locadoras.sql`)

Cada locadora pode ligar a própria conta do Asaas em **Configurações > Recebimentos pelo Asaas**
(só administrador). Com a conta ligada:

- Os lembretes de mensalidade e as cobranças de parcela vencida com o campo **Pix copia e cola**
  levam o Pix de uma **cobrança do Asaas só daquela parcela**, criada no momento do envio com o valor
  da mensagem (lembrete: saldo da parcela, vencendo no dia do vencimento; parcela vencida: valor
  atualizado com multa e juros, vencendo no dia do envio). Uma cobrança pendente por parcela: um novo
  envio reaproveita a cobrança e só altera valor/vencimento no Asaas.
- Quando o motorista paga, o Asaas chama `https://rodatrampo.com/integracoes/asaas/locadoras/{id da locadora}`
  e o sistema lança o recebimento na parcela (baixa automática), separando multa e juros pelo valor pago.
  Cada evento é processado uma vez só.
- Parcela recebida por outro meio, cancelada, excluída ou com o saldo alterado tem a cobrança cancelada
  no Asaas pelo processador da mensageria (até 5 tentativas; depois, o motivo aparece na tela).
- **Financeiro > Parcela > Gerar Pix do Asaas** (administrador/gerente, parcela em aberto): cria ou
  atualiza na hora a cobrança da parcela (saldo + multa e juros calculados para hoje; vence no vencimento
  da parcela ou hoje, se já venceu) e mostra o Pix copia e cola para enviar ao motorista por fora. É a
  mesma cobrança usada pelas mensagens, com a mesma baixa automática (migration
  `20270112000100_asaas_pix_parcela.sql`).
- Se o Asaas falhar no envio, a mensagem sai com o Pix estático da chave de Configurações > Empresa
  (sem baixa automática). Sem chave na empresa, a mensagem falha com o motivo.
- Estorno no Asaas não desfaz o recebimento sozinho: a cobrança fica "Estornada" e o financeiro
  ajusta manualmente.
- Nenhuma variável de ambiente nova: a chave de cada locadora fica no Supabase Vault e o token do
  webhook só como SHA-256.

Passos: `npx supabase db push` (as duas migrations); publicar a aplicação. Para cada locadora: no Asaas, cadastrar uma chave
Pix (Pix > Minhas chaves) e gerar a chave da API (Integrações > Chaves de API); no Rodatrampo, colar a
chave em Configurações > Recebimentos pelo Asaas. O sistema confere a chave, mostra a conta e cadastra o
webhook na conta da locadora. Os dados bancários continuam em Configurações > Empresa.

## 2. Hospedagem: Cloudflare Workers

Publicado em **https://vetta-locacoes.yuri-yca.workers.dev** (endereço temporário `workers.dev`),
com o adaptador [OpenNext para Cloudflare](https://opennext.js.org/cloudflare). Configuração em
`wrangler.jsonc` e `open-next.config.ts`.

### Publicação automática pelo GitHub

Cada push na `main` de `Yuri-M1/vetta_locacoes` (inclusive um merge) dispara o **Workers Builds**.
Confira em Cloudflare > Workers & Pages > **vetta-locacoes** > Settings > Builds > Production:

- **Diretório raiz:** `/`; **Include paths:** `*`; **Disable builds:** desativado.
- **Build command:** `pnpm exec opennextjs-cloudflare build`
- **Deploy command:** `pnpm exec opennextjs-cloudflare deploy -- --keep-vars`
- **Variables and secrets do build:** `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `NEXT_PUBLIC_SITE_URL`. O Next.js embute esses valores
  públicos no build. O Cloudflare não lê o arquivo local `.env.nuvem`.

Mantenha os segredos de execução, como `SUPABASE_SERVICE_ROLE_KEY` e os tokens do WhatsApp, em
**Settings > Variables and secrets** do Worker, não no build. Aplique as migrations antes do push
que depende delas. Acompanhe o resultado em **Deployments** e confira o commit publicado.

### Publicação manual pelo Docker

```bash
pnpm deploy:cloudflare
```

Requisitos na máquina: **Docker em execução** e `npx wrangler login` feito uma vez (conta do
Cloudflare). O script `scripts/deploy-cloudflare.mjs`:

1. copia só os arquivos versionados (`git ls-files`) para uma pasta temporária, **sem nenhum
   `.env`** — o adaptador embute no Worker o conteúdo de `.env`/`.env.local` como valores padrão,
   e na pasta do projeto isso levaria as chaves do Supabase local para a nuvem (o script confere
   o resultado e cancela se algo for embutido);
2. faz o build e a publicação num contêiner Linux (`node:24-bookworm`): o OpenNext não funciona
   no Windows (cria links simbólicos, que exigem o Modo de Desenvolvedor);
3. lê de `.env.nuvem` as variáveis públicas (`NEXT_PUBLIC_*`, embutidas no build) e envia
   `SUPABASE_SERVICE_ROLE_KEY` e as `WHATSAPP_*` (se houver) como **segredos do Worker**.

Se usar a publicação manual para ativar o WhatsApp ou trocar uma chave, edite `.env.nuvem` e rode
`pnpm deploy:cloudflare` de novo. Mantenha as variáveis públicas do build automático em sincronia.

### Domínio rodatrampo.com
O nome do Worker continua `vetta-locacoes` (renomear criaria outro Worker e quebraria a publicação
automática); o domínio é só um endereço a mais.
1. Adicione a zona **rodatrampo.com** à conta do Cloudflare (Websites > Add a domain) e troque os
   nameservers no registro do domínio.
2. Cloudflare > Workers & Pages > vetta-locacoes > Settings > Domains & Routes > *Add custom domain*:
   `rodatrampo.com` (e, se quiser, `www.rodatrampo.com`).
3. Atualize `NEXT_PUBLIC_SITE_URL=https://rodatrampo.com` no Workers Builds e em `.env.nuvem` e
   faça uma nova publicação (o valor é embutido no build).
4. Supabase > Authentication > URL Configuration: **Site URL** `https://rodatrampo.com` e
   **Redirect URLs** `https://rodatrampo.com/**` (mantenha o endereço `workers.dev` até a troca terminar).
5. WhatsApp: na Meta, troque a URL do webhook para `https://rodatrampo.com/integracoes/whatsapp/webhook`;
   rode `scripts/configurar-mensageria.mjs` de novo com a URL nova (o agendador do banco chama
   `/integracoes/mensagens/processar`). O endereço `workers.dev` continua respondendo enquanto não
   for desligado, então nada para durante a troca.

### Observações
- **Plano:** a conta está no Workers Free (10 ms de CPU por requisição, 100 mil requisições/dia).
  Medido na publicação (21/12/2026, 501 requisições, nenhum erro): CPU mediana ≈ 11 ms, p90 ≈ 109 ms,
  máximo ≈ 480 ms (dashboard, relatórios e PDFs). O Cloudflare tolera excessos ocasionais, mas com uso
  real as telas mais pesadas tendem a falhar com **erro 1102**. Para uso contínuo, assine o
  **Workers Paid** (US$ 5/mês; Workers & Pages > Plans): limite padrão de 30 s de CPU, sem mudar código.
- Logs: Cloudflare > Workers & Pages > vetta-locacoes > Observability (já ligado no `wrangler.jsonc`).
- O pdfkit e o logo dos PDFs vão dentro do bundle (`src/lib/pdfkit.ts`, `src/lib/pdf-logo.ts`): no
  Worker não há sistema de arquivos com `node_modules` ou `public/`. A dependência
  `unicode-properties` tem um patch (`patches/`) pelo mesmo motivo.
- Alternativa sem Cloudflare: qualquer provedor com runtime Node (`pnpm build && pnpm start`).

## 3. WhatsApp Business Cloud API (envio de contratos)

Sem estas variáveis o botão "Enviar contrato pelo WhatsApp" fica desativado (nada é simulado) e a
equipe registra a entrega manual.

1. Em **Meta Business Suite**, verifique a empresa e crie um app do tipo *Business* com o produto
   **WhatsApp**. Cadastre e verifique o número de telefone da empresa.
2. Crie um **usuário do sistema** com a permissão `whatsapp_business_messaging` e gere um token
   permanente → `WHATSAPP_ACCESS_TOKEN`.
3. Em *WhatsApp > API Setup*, copie o **Phone number ID** → `WHATSAPP_PHONE_NUMBER_ID`.
4. Crie e envie para aprovação um **modelo de mensagem** (categoria *Utilidade*, idioma
   Português (BR)) com **cabeçalho do tipo Documento** e corpo com duas variáveis, por exemplo:
   "Olá, {{1}}! Segue o contrato {{2}} da sua locação com a locadora. Para assinar, acesse
   assinador.iti.br com sua conta gov.br (prata ou ouro), assine o PDF e devolva por aqui. A locadora
   nunca pede sua senha gov.br." Aprovado, informe o nome em `WHATSAPP_CONTRACT_TEMPLATE`.
   Sem modelo, o sistema envia o documento com legenda, que a Meta só entrega se o motorista
   tiver falado com a empresa nas últimas 24 horas.
5. Configure as variáveis **apenas no servidor** (veja `.env.example`) e reinicie a aplicação.
   Configurações > Contratos e integrações mostra "Configurado".

### Testar antes do número oficial
- O app de testes da Meta já vem com um **número remetente de teste** gratuito. Em *API Setup*,
  adicione até 5 **números destinatários de teste** (cada um confirma por código no WhatsApp) e use
  o Phone number ID do número de teste. Só esses destinatários recebem as mensagens.
- **Não registre um número pessoal como remetente**: ao ativar um número na Cloud API ele deixa de
  funcionar no aplicativo WhatsApp comum daquele celular. Use um número dedicado da empresa.
- O token temporário do painel expira em 24 horas; para uso contínuo, gere o token permanente do
  usuário do sistema (passo 2).

### Mensageria (disparos, agendamentos e respostas)

Usa o mesmo número e o mesmo token do item anterior (o token precisa também de
`whatsapp_business_management`). Passos adicionais:

1. **Número no app certo**: o número precisa estar em uma conta do WhatsApp Business (WABA) do
   mesmo portfólio empresarial do app. Se foi cadastrado em outra conta pessoal/portfólio, compartilhe
   a WABA com o portfólio do app (Configurações do negócio > Contas > Contas do WhatsApp) ou
   cadastre o número no portfólio do app. No app: *WhatsApp > Configuração da API* → o número
   aparece em "De"; copie o **Phone number ID** e o **WhatsApp Business Account ID**.
2. **Usuário do sistema** (Configurações do negócio > Usuários do sistema): atribua o app e a WABA
   com controle total e gere o token permanente com `whatsapp_business_messaging` e
   `whatsapp_business_management` → `WHATSAPP_ACCESS_TOKEN`.
3. **App Secret** (Configurações do app > Básico > Chave secreta do app) → `WHATSAPP_APP_SECRET`.
4. Escolha um texto aleatório → `WHATSAPP_WEBHOOK_VERIFY_TOKEN`; gere `MESSAGING_CRON_SECRET` com
   `openssl rand -hex 32`. Coloque tudo em `.env.nuvem` e publique (`pnpm deploy:cloudflare`).
5. **Webhook** (app > WhatsApp > Configuração): URL de retorno
   `https://<seu-endereço>/integracoes/whatsapp/webhook`, token de verificação = o do passo 4;
   clique em "Verificar e salvar" e **assine o campo `messages`**.
6. **Agendador**: `node --env-file=.env.nuvem scripts/configurar-mensageria.mjs` (grava URL e
   segredo no Vault; o pg_cron passa a chamar o processador a cada minuto quando houver mensagens).
7. **Modelos**: informe `WHATSAPP_BUSINESS_ACCOUNT_ID` (o WABA ID do número). Em Mensagens > Modelos,
   cadastre o texto e a origem de cada variável ({{1}} = primeiro nome, {{2}} = vencimento etc.): ao
   salvar, o sistema envia o modelo para aprovação da Meta (ou, se já existir lá com o mesmo nome e
   idioma, confere se o texto é igual). A lista mostra a situação na Meta; envio imediato só com
   modelo aprovado, e disparo com modelo inexistente na Meta é recusado. Sem o WABA ID, o sistema
   não confere e o modelo precisa ser criado à mão no WhatsApp Manager com o mesmo nome e texto.
8. **Registro do número**: se o número ainda não estiver ativo na Cloud API, registre-o
   (WhatsApp Manager > Telefones, ou `POST /{phone-number-id}/register` com o PIN de duas etapas).
   O número deixa de funcionar no aplicativo WhatsApp Business do celular, salvo se a conta usar
   a coexistência oferecida pela Meta.

### WhatsApp pela Vonage (alternativa à Cloud API da Meta)

Com `WHATSAPP_PROVIDER=vonage`, contratos, disparos e conversas saem pela **Messages API da Vonage**.
O restante (filas, agendador, histórico, opt-out por SAIR) funciona igual. Variáveis em `.env.example`.

1. **Aplicação Vonage** (Dashboard > Applications): capacidade **Messages** ligada e o número do
   WhatsApp Business **vinculado** à aplicação. Copie o **Application ID** → `VONAGE_APPLICATION_ID`.
2. **Chave privada**: é o arquivo `private.key` baixado ao gerar o par de chaves (a página da aplicação
   mostra só a chave **pública**, que não serve para assinar). Cole o conteúdo inteiro, de
   `-----BEGIN PRIVATE KEY-----` a `-----END PRIVATE KEY-----`, em `VONAGE_PRIVATE_KEY`. Se o arquivo
   se perdeu, gere um novo par na aplicação (o anterior deixa de valer).
   API key + secret (`VONAGE_API_KEY` + `VONAGE_API_SECRET`) **não servem** quando o número de WhatsApp
   está vinculado a uma aplicação (o caso normal): a Vonage responde 401 "You did not provide correct
   credentials". Só funcionam para número sem aplicação, e sem consulta ou criação de modelos.
3. **Número** → `VONAGE_WHATSAPP_NUMBER` (DDI + número, só dígitos). **Endereço**:
   `VONAGE_MESSAGES_API_URL=https://api.nexmo.com/v1/messages` (produção). O sandbox
   (`https://messages-sandbox.nexmo.com/v1/messages`) só envia do número do sandbox para quem entrou nele.
4. **Modelos**: `VONAGE_WABA_ID` = WABA ID do número na Vonage (WhatsApp Manager / Channel Manager).
   Mensagens > Modelos passa a enviar e conferir os modelos nessa conta. Modelos aprovados em outra
   WABA (por exemplo, a de teste da Meta) **não valem**: abra cada modelo e salve de novo para enviá-lo
   à aprovação na conta da Vonage.
5. **Webhook**: na aplicação, use `https://rodatrampo.com/integracoes/whatsapp/vonage` como
   **Inbound URL** e **Status URL** (POST). Copie a **Signature secret** da conta (Dashboard > Settings)
   → `VONAGE_SIGNATURE_SECRET`; cada chamada traz um JWT assinado com ela e o hash do corpo, conferidos
   pelo sistema (sem a variável, o webhook responde 503).
6. **Contratos**: a Vonage baixa o PDF de um endereço; o sistema gera um link assinado do armazenamento
   privado válido por **30 minutos** só para esse envio. Para iniciar conversa fora da janela de 24 h,
   aprove um modelo com cabeçalho de documento e informe o nome em `WHATSAPP_CONTRACT_TEMPLATE`.
7. Cadastre as variáveis como **segredos do Worker** (Cloudflare > Workers > vetta-locacoes >
   Settings > Variables and Secrets, ou `npx wrangler secret put NOME`) e troque
   `WHATSAPP_PROVIDER` para `vonage`. Configurações > Contratos e integrações mostra
   "WhatsApp Business (Vonage)".

### Tabela FIPE (simulações de locação)

A busca do valor FIPE usa a API pública `fipe.parallelum.com.br`, sem configuração (500 consultas por
dia por IP). Se o limite for atingido, crie um token gratuito no site e informe `FIPE_API_TOKEN` no
`.env.nuvem` antes de publicar. Sem a API, o valor FIPE é digitado à mão.

### Instagram @rodatrampo (anúncios de veículos — migration `20270113000100_anuncios_veiculos.sql`)

As locadoras montam a arte do veículo na aba **Anúncio** e pedem a publicação; a administração da
plataforma aprova em **/admin/anuncios** e o servidor publica a imagem no **feed** do @rodatrampo pela
Graph API (Content Publishing). Sem as variáveis abaixo, a fila funciona, mas o botão "Aprovar e publicar"
fica desabilitado: nada é publicado nem simulado.

1. No app do Instagram, transforme o @rodatrampo em **conta profissional** (Empresa ou Criador de
   conteúdo) e vincule-a a uma **Página do Facebook** do mesmo portfólio empresarial do app da Meta
   (o mesmo app da mensageria serve).
2. Em developers.facebook.com, no app: adicione o produto **Instagram** (API do Instagram com login do
   Facebook) e as permissões `instagram_basic`, `instagram_content_publish`, `pages_show_list` e
   `pages_read_engagement`. O app precisa estar no modo **Ao vivo**. Se a Meta exigir acesso avançado para
   `instagram_content_publish`, envie o app para análise (App Review) explicando que ele publica só no
   perfil da própria empresa.
3. Em business.facebook.com > Usuários do sistema: atribua ao usuário do sistema a Página e a conta do
   Instagram e gere um **token permanente** com as permissões acima.
4. Descubra o id da conta do Instagram (não é o @):
   `GET https://graph.facebook.com/v23.0/me/accounts?fields=name,instagram_business_account{id,username}`
   com o token; use o `instagram_business_account.id`.
5. No `.env.nuvem`: `INSTAGRAM_ACCESS_TOKEN` e `INSTAGRAM_USER_ID` (opcionais: `INSTAGRAM_API_VERSION`,
   padrão `v23.0`; `INSTAGRAM_GRAPH_HOST=graph.instagram.com` só se usar token do "login do Instagram",
   que expira em 60 dias). Suba os segredos ao Worker e publique. O /admin/anuncios passa a mostrar
   "Instagram conectado".

Como funciona a publicação: a arte (JPEG 1080 × 1350) fica no bucket privado `vehicles`, em
`{veículo}/anuncios/`; ao aprovar, o servidor gera uma URL assinada de 1 hora só para o Instagram baixar a
imagem. Limite da Meta: cerca de 100 publicações pela API a cada 24 horas por conta. Se a publicação
falhar, o pedido fica como "Falha ao publicar" com o motivo e pode ser aprovado de novo; um pedido parado
em "Publicando" por mais de 10 minutos também pode ser reenviado — confira antes no perfil se ele não saiu.

### Cadastro do motorista interessado (migration `20270114000100_motoristas_interessados.sql`)

O botão "Cadastre-se" do anúncio pago aponta para `https://cadastromotorista.rodatrampo.com/{código}` (o
link de cada veículo aparece na aba **Anúncio** e no /admin/anuncios). Para o subdomínio funcionar:

1. Aplique a migration (`npx supabase db push`).
2. No painel da Cloudflare: Workers e Pages > o Worker do Rodatrampo > Configurações > Domínios e rotas >
   **Adicionar domínio personalizado** `cadastromotorista.rodatrampo.com` (a zona rodatrampo.com já está na
   Cloudflare; o DNS e o certificado são criados automaticamente).
3. Confira: `https://cadastromotorista.rodatrampo.com/` leva à landing, e o link de um anúncio ativo abre o
   formulário. Outro endereço? Defina `NEXT_PUBLIC_DRIVER_SIGNUP_URL` (ex.: `https://cadastro.exemplo.com`)
   antes do build e adicione esse domínio ao Worker.

Os e-mails (confirmação, aviso à locadora e resultado) usam o Resend já configurado; sem `RESEND_API_KEY`
o fluxo funciona sem e-mails. A resposta do motorista vai para o e-mail cadastrado em Configurações >
Empresa, então confira que ele está preenchido.

## 4. Verificação pós-implantação

- Login, recuperação de senha (e-mail chega e o link funciona) e logout.
- Financeiro (com um usuário gerente): registrar um recebimento de teste em ambiente de
  homologação, abrir o recibo e baixar o PDF; exportar um relatório em Excel e PDF.
- Conferir em Configurações > Empresa a multa, os juros e a tolerância padrão antes de cadastrar
  locações (os percentuais ficam gravados em cada locação).
- Operador não acessa `/financeiro` nem `/configuracoes/empresa`.
- Contratos: completar Configurações > Empresa (razão social, CNPJ, endereço, contato, foro),
  cadastrar uma locação de homologação, abrir a aba Contrato e conferir o PDF; registrar a
  entrega e o upload de um PDF assinado de teste; abrir a prévia em Configurações > Contratos.
- Publicar a versão do modelo revisada por advogado antes do uso comercial.
- Dashboard (gerente): trocar o período e os filtros de veículo/motorista; conferir que os cards
  batem com Financeiro no mesmo período; abrir um veículo pelo ranking. Operador não vê valores.
- Vistorias: iniciar a vistoria de entrega de uma locação de homologação pelo celular, fotografar
  com a câmera, concluir, abrir o PDF e a comparação após a devolução.
- Instalação do PWA no celular (Android: "Instalar app"; iOS: Compartilhar > Tela de início).
  Com o app aberto, ativar o modo avião: aparece o aviso "Sem conexão" e, ao navegar, a página
  offline. Em DevTools > Application > Cache Storage só devem existir arquivos `/_next/static`,
  ícones, logos e `/offline`.

## 5. Ambiente local: dados de demonstração

```bash
pnpm db:reset   # banco limpo, seed (empresa, motoristas e veículos DEMO) e usuários de demonstração
pnpm db:demo    # opcional: locações, parcelas, pagamentos, cauções, manutenções, despesas e contratos
```
O `db:demo` recusa qualquer URL que não seja localhost/127.0.0.1. Rode os testes E2E sem ele
(ou após um novo `db:reset`).
