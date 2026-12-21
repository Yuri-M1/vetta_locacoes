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
4. **Authentication > URL Configuration**: Site URL = URL de produção; Redirect URLs =
   `https://<dominio>/**`.
5. **Authentication > Emails**: copie os templates de `supabase/templates/` (recuperação e
   convite) e configure um SMTP próprio (o SMTP padrão do Supabase tem limite baixo).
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

## 2. Hospedagem do Next.js

Qualquer provedor com runtime Node (ex.: Vercel). Variáveis: veja `.env.example`.
`SUPABASE_SERVICE_ROLE_KEY` deve ser configurada apenas como variável de servidor.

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
   "Olá, {{1}}! Segue o contrato {{2}} da sua locação com a Vetta. Para assinar, acesse
   assinador.iti.br com sua conta gov.br (prata ou ouro), assine o PDF e devolva por aqui. A Vetta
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
