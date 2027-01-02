# Arquitetura

## Visão geral

```
Navegador (PWA, mobile first)
   │  Server Components / Server Actions (Next.js 16; Cloudflare Workers via OpenNext, nodejs_compat)
   ▼
Next.js ──► Supabase (cliente com a sessão do usuário; RLS aplicado)
   │
   └──► Supabase Admin (service role) — SOMENTE para administrar usuários no Auth
PostgreSQL = fonte oficial dos dados. Cálculos financeiros em SQL (funções/visões).
```

- **Autorização em três camadas**: `src/proxy.ts` (checagem otimista de sessão), páginas e
  Server Actions (`requireProfile` / `requirePermission` em `src/lib/auth/session.ts`) e, como
  barreira definitiva, **RLS no PostgreSQL**. A interface nunca é a única proteção.
- **Server Actions** validam a entrada com os mesmos schemas Zod do formulário
  (`src/schemas`), devolvem `ActionResult` e traduzem erros do banco sem expor detalhes.
- **Renderização dinâmica**: todas as telas são por usuário; `cacheComponents` está desligado
  em `next.config.ts` (o template do Next 16.5 o liga por padrão). Reavaliado na Fase 7: mantido
  desligado — praticamente nada é compartilhável entre usuários e os dados financeiros precisam
  estar sempre atuais. `experimental.useOffline` também não é usado (reenvia Server Actions).

## Multi-locadora (SaaS)

Cada locadora cliente é um **tenant** (`public.tenants`). Os dados existentes pertencem à
locadora legada Vetta Locações (`00000000-0000-4000-a000-000000000001`, isenta de cobrança).

- **Isolamento no banco**: 35 tabelas de negócio têm `tenant_id` (padrão
  `private.insert_tenant_id()`) e a política RESTRICTIVE `tenant_isolation`
  (`tenant_id = private.current_tenant_id()`), somada às políticas por papel. O Storage tem a
  política RESTRICTIVE `storage_tenant_isolation` (o 1º segmento do caminho precisa ser um registro
  visível ao usuário; logotipo em `<tenant>/logo/<uuid>.ext`).
- **`private.current_tenant_id()`**: com usuário, a locadora do perfil, só se o perfil estiver ativo
  e a locadora com acesso liberado; sem usuário (pg_cron, service role), o GUC `app.tenant_id` ou o
  cabeçalho `x-rodatrampo-tenant` enviado com a chave service_role. Locadora bloqueada não enxerga
  nada além do próprio perfil.
- **Funções `security definer`** pertencem ao papel `rt_definer` (NOLOGIN), que está sujeito às
  mesmas políticas de locadora: uma função esquecida não vaza dados de outra locadora. Exceções
  (funções da plataforma, autenticação, rotinas que percorrem todas as locadoras) ficam em
  `private.definer_owner_exempt`. **Toda migration que cria função `security definer` termina com
  `select private.assign_definer_owner();`** (o teste pgTAP 18 exige que reste 0 para mover).
- **Numeração por locadora** (LOC, despesas, recibos, vistorias…): `private.tenant_counters` +
  triggers `a00_<tabela>_number`. Índices únicos (CPF, placa, nomes, números) também por locadora.
- **Mensalidade por veículo**: `private.tenant_monthly_price` = preço por veículo (padrão em
  `platform_settings.price_per_vehicle`, negociável em `tenants.price_per_vehicle`) × veículos cadastrados
  (sem excluídos e vendidos), mínimo 1. Usada na assinatura, no MRR, na inadimplência e na previsão.
- **Landing**: site estático em `landing/` (Worker próprio, landing.rodatrampo.com); `/` do sistema
  redireciona o visitante para ela (`NEXT_PUBLIC_LANDING_URL`) e quem está logado para o painel.
- **Assinatura** (`private.tenant_state`): `teste` (7 dias desde o cadastro) → `teste_expirado`;
  pago: `em_dia` → `atrasada` (carência configurável, padrão 5 dias) → `bloqueada`; também
  `isenta` e `suspensa`. Acesso liberado em teste, em dia, atrasada e isenta.
  `public.my_subscription()` alimenta o aviso no topo e a tela `/assinatura`.
- **Cadastro público** (`/cadastro`): Server Action com a service role chama
  `public.tenant_signup` (cria a locadora e copia os padrões: tipos de veículo, categorias de
  manutenção, modelos de contrato publicados) e cria o usuário administrador já confirmado. Limite de
  5 por hora por hash do IP; campo isca contra robôs.
- **Manual do teste**: a ativação da nova locadora enfileira uma entrega privada, tentada imediatamente após a criação do usuário; o agendador tenta novamente quando necessário. O servidor valida o SHA-256 do PDF do bucket privado `trial-materials` e envia o anexo via Resend. Veja `docs/manual-teste.md`.
- **Painel da plataforma** (`/admin`, usuários em `platform_admins`, marcados por
  `app_metadata.platform_admin`): visão geral (MRR, inadimplência, recebido, previsão de receita,
  testes terminando, mensalidades vencendo), locadoras com contagens (veículos, motoristas, locações,
  usuários) e registro manual de pagamentos, estornos, ajustes e suspensão — tudo por funções
  `platform_*` que exigem administrador da plataforma.
- **Cobrança automática (Asaas)**: cobrança avulsa por período (não assinatura do Asaas, porque o
  valor muda com a frota). `platform_billing_charge_prepare` calcula valor e vencimento no banco e
  garante uma única fatura em aberto por locadora (`tenant_charges`); o pg_cron chama
  `/integracoes/asaas/cobrancas` quando há locadoras a cobrar; o webhook `/integracoes/asaas/webhook`
  (token no cabeçalho `asaas-access-token`) chama `platform_billing_webhook`, idempotente pelo id do
  evento (`private.asaas_events`), que registra o pagamento com a mesma regra do painel. Funções de
  servidor só para a service role; chave do Asaas só no Worker. Sem chave, nada é simulado.
- **E-mails (Resend)**: convite e redefinição de senha pelo SMTP do Resend no Supabase Auth (modelos
  em `supabase/templates`); e-mails automáticos às locadoras (boas-vindas, fim do teste, pagamento
  recebido, bloqueio) decididos no banco por `platform_email_pending` e reservados por
  `platform_email_claim` (`tenant_emails`, um por locadora + tipo + referência), montados em
  `src/modules/emails/templates.ts` e enviados pela API do Resend com chave de idempotência. O pg_cron
  `rodatrampo-emails` chama `/integracoes/emails/processar` de hora em hora; boas-vindas e pagamento
  saem na hora (`after()`). Sem `RESEND_API_KEY`, nada é enviado nem simulado.
- **Anúncios no Instagram @rodatrampo**: cada veículo tem um anúncio (`vehicle_listings`: semana, caução e
  parcelas, quem paga manutenção e seguro). A arte é desenhada no navegador (canvas, modelo fixo, sem IA) e
  enviada ao bucket `vehicles` em `{veículo}/anuncios/`; `listing_post_request` cria o pedido com a
  fotografia dos valores. A plataforma aprova em `/admin/anuncios` (`platform_listing_post_claim` reserva o
  pedido e confere que o veículo segue disponível) e o servidor publica no feed pela Graph API
  (`src/lib/integrations/instagram.ts`) com uma URL assinada de 1 h; o resultado volta por
  `platform_listing_post_result`. Um pedido em andamento por anúncio (índice único parcial).
- **Motorista interessado** (botão "Cadastre-se" do anúncio pago): cada anúncio tem um código público
  (`vehicle_listings.public_code`, imutável). `cadastromotorista.rodatrampo.com/{código}` é reescrito pelo
  proxy (`src/proxy.ts`) para a rota pública `/cadastro-motorista/{código}`. O formulário (5 etapas,
  `src/modules/driver-leads/lead-form.tsx`) chama Server Actions sem sessão que usam a service role só
  depois de validar: `driver_lead_create` (limite de 5 por hora por hash de IP, status `enviando`) →
  URLs de envio assinadas do bucket privado `driver-leads` → o navegador envia os arquivos →
  `driver_lead_submit` (token do envio, arquivos conferidos no Storage, status `em_analise`, aviso no sino
  dos administradores). E-mails ao motorista e aos administradores pelo Resend (`after()`). O
  administrador analisa em `/motoristas/interessados` (`driver_lead_decide`; reprovar exige motivo) e,
  aprovado, cadastra como motorista com os dados preenchidos (`driver_lead_link_driver`). O pg_cron
  `rodatrampo-interessados-limpeza` apaga envios não concluídos em 2 dias.
- Rotinas do sistema (mensageria, despesas recorrentes) percorrem as locadoras com o GUC de cada
  uma; locadora sem acesso não recebe envios.

## Estrutura

```
src/
  app/
    (auth)/            login, recuperar-senha, redefinir-senha (sem shell)
    (app)/             telas autenticadas (layout com sidebar/bottom nav)
      dashboard/ motoristas/ veiculos/ locacoes/ financeiro/ manutencao/
      contratos/ vistorias/ mensagens/ relatorios/ configuracoes/ perfil/
    integracoes/       webhook do WhatsApp e processador da fila de mensagens (públicas, com assinatura/segredo)
    auth/              confirm (links de e-mail), sair (logout POST), conta-inativa
    manifest.ts        manifesto do PWA
  components/
    ui/                shadcn/ui (ajustados para toque: 44px no celular)
    layout/            sidebar, bottom-nav, header, page-header, nav-items
    forms/             form-field, masked-input, native-select, password-input…
    common/            logo, selos (situação/vencimento), lista/busca/filtros, abas, histórico
    media/             envio (câmera/galeria), galeria e visualização em tela cheia
    dashboard/         gráficos (Recharts, com visão em tabela) e ranking por veículo
  lib/
    br/                CPF, CNPJ (inclui alfanumérico), telefone, CEP, BRL, datas (America/Sao_Paulo)
    auth/              permissões (matriz por papel), sessão, rotas públicas
    supabase/          clientes: browser, server, admin (service role), proxy
  modules/<dominio>/   Server Actions e componentes de cada domínio
  schemas/             schemas Zod compartilhados cliente/servidor
  types/database.ts    tipos gerados do banco (pnpm db:types)
supabase/
  migrations/          SQL versionado
  templates/           e-mails do Auth em pt-BR
  tests/database/      testes pgTAP (RLS)
tests/
  unit/                Vitest
  e2e/                 Playwright
scripts/               criação de admin, usuários demo, geração da marca, configuração da mensageria
```

## Convenções do banco

- PK `uuid`, `created_at`/`updated_at` (`timestamptz`), trigger `private.set_updated_at()`.
- Valores monetários em `numeric(14,2)`; nunca `float`.
- "Hoje" e vencimentos calculados com `private.today_br()` (America/Sao_Paulo), nunca com o
  fuso da sessão. Colunas `date` chegam ao cliente como `'AAAA-MM-DD'` e são formatadas sem
  conversão de fuso (`formatDate`).
- Documentos (CPF/CNPJ/CEP) gravados sem máscara; telefones em E.164.
- Auditoria: trigger genérico `private.audit_row_change()` + RPC `public.log_event()`.
- Funções auxiliares de segurança no schema `private` (não exposto pela API).

## Decisões registradas

| Decisão | Motivo |
| --- | --- |
| Paleta do quadro oficial de identidade (`#0A1522`, `#C89A58`…) em vez da "paleta sugerida" da especificação | O quadro é a fonte oficial da marca; cores centralizadas em `globals.css` |
| Tema escuro (marinho) como padrão | Regra da marca: "marinho é o fundo padrão" |
| Cadastro público desativado no Auth | Sistema interno: só o administrador cria usuários || Cadastro público desativado no Auth; novas locadoras só por `/cadastro` (Server Action + service role) | O cadastro cria locadora e administrador juntos, com limite por IP; ninguém cria conta solta pelo endpoint do Auth |
| Papel vem de `app_metadata` (só service role) e é mantido em `profiles.role` | `user_metadata` é editável pelo próprio usuário |
| Links de e-mail com `token_hash` (`/auth/confirm`) | Funciona mesmo abrindo o e-mail em outro dispositivo |
| `<select>` nativo nos formulários | Seletor do sistema no celular; melhor acessibilidade |
| CNPJ alfanumérico aceito | IN RFB 2.229/2024 (novas inscrições desde jul/2026) |
| Exclusão lógica (`deleted_at`) em motoristas e veículos | Preserva histórico, contratos e auditoria; únicos parciais permitem recadastrar a placa/CPF |
| Upload direto do navegador ao Storage + registro por Server Action | Evita o limite de corpo das Server Actions; o servidor confere caminho e existência do arquivo |
| Compressão de imagem no aparelho | Economiza dados móveis e armazenamento; o original não é necessário para documentos |
| "Locado" controlado só pelas locações | Situação do veículo sempre coerente com os contratos ativos |
| Valores de formulário fora dos módulos `'use client'` | Funções de módulos de cliente não podem ser chamadas no servidor |
| Cronograma e valores das parcelas calculados no PostgreSQL (`rental_schedule`), inclusive a prévia | Uma única fonte para tela, parcelas geradas e relatórios |
| Pagamento após o uso: cada parcela vence no dia seguinte ao fim do seu período; o primeiro vencimento fica entre o dia seguinte ao início e o fim do primeiro período completo (padrão) | O motorista não paga semana/mês adiantado sem ter rodado. Data anterior ao fim do 1º período cria um proporcional que vence nela, e o ciclo passa a começar ali (`private.billing_anchor`) |
| Mudanças após a ativação só por RPCs `rental_*` (`security definer`) | Status, parcelas e situação do veículo mudam juntos, na mesma transação |
| "Vencido" é derivado (em aberto + vencimento < hoje) | Não depende de rotina agendada |
| Parcela editável (vencimento, aluguel, taxas, desconto, descrição) e excluível só por RPC com motivo (`receivable_update`/`receivable_delete`) | Negociações com o locatário acontecem; o motivo vai para o histórico da locação e a auditoria guarda antes/depois. Parcela com recebimento ativo não é excluída; com histórico de pagamentos/ajustes vira "cancelada" em vez de sumir |
| Período da parcela não é editável (use aditamento) | Os dias da parcela definem o pró-rata; mudar isso é mudar o contrato |
| Disponibilidade por índices únicos parciais | Impede locação dupla mesmo com cliques simultâneos |
| Segmentos `rental_vehicles` | Troca de veículo sem perder km e histórico de cada carro |
| Credenciais da nuvem em `.env.nuvem` (não `.env.production`) | O Next carrega `.env.production` sozinho no build/start local |
| Recebimentos, ajustes e cauções só por RPCs; estorno em vez de exclusão | Saldo, situação e histórico mudam juntos; trilha financeira completa |
| Juros, multa e desconto como ajustes da parcela (`receivable_adjustments`) | O valor original fica intacto; cada acréscimo/abatimento tem motivo, data e autor |
| Multa/juros sugeridos pelo banco, editáveis na tela | Cálculo oficial no PostgreSQL, mas a negociação com o motorista continua possível |
| Condições de atraso gravadas na locação | Mudar o padrão da empresa não altera contratos já firmados |
| Competência pelo vencimento/data da despesa; caixa pela data do pagamento; caução fora do resultado | Regras 13.7 da especificação; evita contar a mesma receita duas vezes |
| Pagamento acima do saldo recusado | Evita crédito "solto" sem parcela de destino; adiantamento é registrado na própria parcela futura |
| Relatórios montados no servidor e exportados com exceljs/pdfkit (`serverExternalPackages`) | Mesma consulta para tela, Excel e PDF; nada de cálculo só no navegador |
| Comprovantes financeiros no bucket `financial-documents` (admin/gerente); arquivos de manutenção no bucket `vehicles` | Operador registra manutenção com fotos, mas não vê documentos financeiros |
| PDF do contrato gerado no servidor (pdfkit) e registrado por RPC que confere caminho, arquivo no Storage e versão | O banco só aceita contrato cujo arquivo existe; número e versão impressos batem com o registro |
| Número do contrato = número da locação (um contrato por locação, com versões) | O número é conhecido antes de gerar o PDF; fácil de relacionar CTR ↔ LOC |
| Fotografia dos valores (`contract_versions.data`) | Mostra o que foi assinado e detecta dados alterados depois da geração |
| Modelos versionados; publicado é imutável | Contratos antigos sempre correspondem ao texto da época |
| Integração de WhatsApp atrás de uma interface (`WhatsappProvider`) e lida só no servidor | Troca de provedor sem mexer no fluxo; token nunca chega ao navegador |
| Mensageria: fila em `messages` (status pendente → enviando → enviada/entregue/lida/falhou), disparos em `message_dispatches` materializados pelo banco | Agendamento e recorrência (diária/semanal/mensal, ancorada no horário de Brasília) calculados no PostgreSQL; um registro por destinatário com o texto exato enviado |
| pg_cron a cada minuto (`private.messaging_tick`) gera as mensagens vencidas e, se houver pendentes, chama a aplicação por pg_net (URL e segredo no Vault) | Workers não têm processo contínuo; o banco é o relógio e a aplicação só envia |
| Reserva da fila com `FOR UPDATE SKIP LOCKED`; "enviando" há mais de 15 min vira falha, sem reenvio automático | Duas execuções simultâneas não duplicam; em caso de dúvida, a equipe confere e reenvia |
| Modelos de mensagem são cópia local dos aprovados na Meta (nome, idioma, texto) com a origem de cada variável | A Meta só aceita modelo aprovado para iniciar conversa; o texto local serve para prévia e histórico |
| Webhook da Meta valida HMAC e é idempotente (id da mensagem único; status nunca regride) | A Meta reenvia eventos; "lida" não volta a "entregue" |
| "Assinado" só com o PDF assinado no Storage + confirmação da conferência | Envio não é assinatura (regra da especificação); trilha com hash e autor |
| Assinatura gov.br manual (upload) com interface `SignatureProvider` reservada | A API oficial exige credenciamento no ITI; nada é simulado enquanto isso |
| Série mensal do dashboard calculada chamando `finance_summary` mês a mês | Uma única regra de competência/caixa: gráfico, cards e relatórios sempre batem |
| Inadimplência mensal = saldo atual em atraso das parcelas vencidas no mês | Mesma definição do card; não depende de reconstruir saldos históricos |
| Filtros do dashboard na URL (`periodo`, `veiculo`, `motorista`) | Link compartilhável, botão voltar funciona, tudo renderizado no servidor |
| Paleta dos gráficos fixa por série (`components/dashboard/charts.tsx`), validada para o tema escuro | Cor identifica a série em todos os gráficos; legível para daltônicos; tabela como alternativa |
| Vistoria concluída imutável; correção por cancelamento com motivo e nova vistoria | Valor de prova: o que foi registrado na entrega não pode mudar depois da devolução |
| Listas de checklist, acessórios e fotos obrigatórias fechadas no banco (`private.inspection_*`) e espelhadas no front (teste unitário compara) | O banco valida a conclusão; a tela não aceita item que o banco não conhece |
| PDF da vistoria gerado sob demanda (não armazenado), com SHA-256 de cada foto | Sempre reflete o registro imutável; as fotos originais ficam no Storage com hash gravado |
| Vistoria orienta a ativação/encerramento, mas não bloqueia | Operação não para se a vistoria não puder ser feita; o diálogo avisa e sugere a km registrada |
| Service worker só com arquivos públicos imutáveis + `/offline`; sem fila de envio | Nenhum dado pessoal ou financeiro fica no aparelho; reenvio automático poderia duplicar pagamentos |
| Dados de demonstração por script opcional (`pnpm db:demo`) que usa as RPCs do sistema | Cenários realistas sem contornar regras; `db:reset` continua determinístico para os testes |
| Hospedagem no Cloudflare Workers (OpenNext), publicada por `pnpm deploy:cloudflare` em contêiner Linux a partir de cópia limpa | O OpenNext não roda no Windows; a cópia sem `.env` impede que chaves locais sejam embutidas no Worker |
| pdfkit dentro do bundle com fontes registradas (`src/lib/pdfkit.ts`), logo dos PDFs embutido (`src/lib/pdf-logo.ts`), patch no `unicode-properties` | O Worker não tem `node_modules` nem `public/` em disco; o mesmo código funciona em Node |
| Cache incremental do OpenNext só com os arquivos estáticos (sem R2/KV) | As telas são dinâmicas; só /login, /offline etc. são pré-renderizadas |
| Locador pessoa física ou jurídica (`company_settings.person_type`) com o campo `{{locador.qualificacao}}` no modelo de contrato | O sistema também atende locadores PF; a qualificação muda (CPF, RG, estado civil, profissão × CNPJ e sede). O modelo novo é criado como rascunho para revisão antes de publicar |
| Foto de perfil do motorista só aceita imagem (constraint no banco + validação na Server Action) | Um PDF enviado como "foto de perfil" nunca aparecia no cabeçalho, e o envio parecia falhar |
| Despesas recorrentes (`expense_recurrences`) materializadas como despesas pendentes 12 meses à frente, renovadas por pg_cron (06:30 UTC) | As despesas futuras entram nos relatórios, na previsão e em "a pagar" com as mesmas regras das pontuais; cada lançamento pode ser pago ou cancelado individualmente |
| Manutenções previstas em tabela própria (`planned_maintenances`), fora dos resultados realizados | A previsão não mistura estimativa com custo real; ao registrar a manutenção vinculada, a previsão vira "realizada" (trigger) e sai da projeção |
| `finance_forecast` = `finance_summary` mês a mês − manutenções previstas (atrasadas contam no mês atual) | Mesma regra de competência dos relatórios; previsão e realizado sempre batem |
| `finance_periods` (semana de segunda a domingo ou mês): previsto = receita das parcelas × manutenções feitas e previstas + despesas por competência; realizado = recebido × pago | Mesmas fontes do `finance_summary`; o gráfico do veículo compara o esperado com o que entrou e saiu do caixa em cada período |
| E-mails do Auth com a marca do locador: imagem em `{{ .SiteURL }}/marca/logo` (rota pública que lê só o caminho do logotipo por `brand_logo_path`) e nome em `{{ .Data.company_name }}` (metadados das contas, reaplicados quando a empresa muda de nome) | Os modelos do Supabase são estáticos; assim trocar o logotipo ou o nome no sistema muda os próximos e-mails sem mexer no painel. Nenhum outro dado da empresa fica público |
| Logotipo SVG convertido para PNG no navegador antes do envio | Gmail e Outlook não exibem SVG em e-mail |
| Dois tipos de contrato (`contract_kind`: locação, locação + compra), cada um com seu modelo vigente; tipo escolhido na locação e confirmado ao gerar | Operações diferentes (devolução × transferência do veículo) precisam de textos diferentes; a versão gerada guarda o tipo, e o banco recusa modelo de outro tipo |
| Multi-locadora com isolamento por RLS RESTRICTIVE e funções definer de dono `rt_definer` | A barreira continua no banco, inclusive para funções `security definer` antigas, sem reescrever cada uma |
| Arte do anúncio desenhada no navegador (canvas) com modelo fixo, não por IA nem no servidor | Valores sempre exatos (IA erra números), sem custo por imagem e sem gastar CPU do Worker; a plataforma revisa a imagem antes de publicar |
| Publicação no Instagram só depois da aprovação da plataforma, no feed (imagem 1080 × 1350 JPEG) | O @rodatrampo é a marca da plataforma: nada vai a público sem revisão. O Reels só aceita vídeo |
| Cadastro do motorista interessado separado do cadastro de motoristas (`driver_leads`), visível só ao administrador; aprovado, vira motorista pelo formulário normal | O formulário público não pede CNH nem nascimento; dados de quem ainda não é cliente ficam fora da base operacional até a locadora decidir (minimização) |
| Legenda montada no servidor a partir do banco (`vehicle_listing_ad`) e fotografia dos valores no pedido | O que a plataforma aprova corresponde ao que estava gravado no pedido, mesmo que a locadora mude o anúncio depois |
| Pagamentos das locadoras pelo Asaas (cobrança avulsa por período) ou registrados manualmente no painel | Valor variável por veículo calculado no banco; o webhook libera o acesso; o vencimento continua do fim do período anterior se pago dentro da carência |
| Pix copia e cola estático (BR Code) montado no PostgreSQL (`private.pix_brcode`, CRC16 no banco) com a chave da locadora | Sem PSP nem Pix dinâmico: o código sai com valor e referência da parcela; a baixa continua manual no financeiro |
| Botão "Copiar código Pix" = botão de link do modelo (`/pix/{{1}}`, {{1}} = id da mensagem) e página pública que lê `message_pix` por `pix_link` | O WhatsApp não tem botão de copiar com valor variável em todos os provedores; o link funciona na Meta e na Vonage e não expõe dado do motorista |
| Cobrança de parcela vencida em `message_automations` executada pelo `messaging_tick`; uma mensagem por parcela (índice único `receivable_id + automation`) | Sem fila nova: reaproveita a mensageria; o índice impede cobrança duplicada mesmo com duas execuções |
| Recebimentos pelo Asaas da própria locadora: chave no Supabase Vault (`asaas_api_key_{locadora}`), lida só pela service role (`asaas_tenant_credentials`); webhook próprio por locadora com token guardado só como SHA-256 | A chave nunca sai do servidor nem fica em tabela; o webhook identifica a locadora pela URL e não depende de segredo global |
| Cobrança do Asaas criada no envio da mensagem (`resolveAsaasPix` no processador), com o valor calculado pelo banco e sem multa/juros do Asaas | A regra de multa e juros continua do contrato no PostgreSQL; o valor do Pix é sempre o da mensagem |
| Baixa pelo webhook via `receivable_pay` (multa = mínimo entre a multa calculada e o excedente pago; o resto, juros), autorizada por `rodatrampo.system_finance` só sem usuário logado | Mesmo caminho do recebimento manual (recibo, auditoria, status); o atalho não vale para sessões de usuário |
| Botão "Gerar Pix do Asaas" da parcela: `receivable_asaas_quote` (permissão do usuário, valor oficial no banco) e criação no Asaas pelo servidor com a chave do Vault | O usuário nunca toca a chave; a cobrança é a mesma das mensagens (uma pendente por parcela), então o Pix enviado por fora também dá baixa automática |
| Pix estático como reserva quando o Asaas falha; estorno não desfeito automaticamente | A mensagem não deixa de sair; desfazer recebimento é decisão do financeiro |
| Valor atualizado pela mesma regra do recebimento (`private.receivable_late_calc`, percentuais do contrato + carência da empresa) | A mensagem e a tela de recebimento mostram o mesmo valor |
| Locadoras compartilham o número de WhatsApp da plataforma | Uma WABA só; a resposta é associada à locadora da última mensagem enviada ao número |
| Layout de modelo `secoes` (numeração no próprio texto + Ficha de Descrição dos Veículos Locados gerada pelo sistema) ao lado do layout `clausulas` | Preserva o texto e a numeração do locador; a ficha usa os dados reais da locação |
