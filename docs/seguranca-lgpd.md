# Segurança e LGPD

## Papéis

| Papel | Acesso |
| --- | --- |
| Administrador | Tudo, incluindo dados da empresa, usuários e auditoria |
| Gerente | Veículos, motoristas, locações, manutenção e financeiro |
| Operador | Cadastros e operações; sem financeiro, relatórios e configurações restritas |

A matriz da aplicação está em `src/lib/auth/permissions.ts`; o banco aplica a mesma regra por RLS.

## Regras garantidas no banco

- RLS habilitado em todas as tabelas com dados privados; `anon` não tem privilégio algum.
- Usuário **inativo** perde acesso a todos os dados (as políticas exigem perfil ativo) e tem o
  login bloqueado no Auth (`ban_duration`).
- Só administradores alteram papel, situação ou e-mail de perfis; o próprio usuário altera
  apenas nome e telefone. Sempre existe ao menos um administrador ativo.
- `audit_logs` é somente leitura para administradores; gravação apenas por trigger/`log_event`.
- Notificações: o usuário só lê as próprias e só pode marcar como lidas.
- Motoristas, veículos e arquivos: leitura, cadastro e edição pela equipe ativa; **sem DELETE**
  pela API. A exclusão é lógica (`deleted_at`), restrita a admin/gerente por trigger, e o registro
  excluído não pode mais ser alterado. Remoção de fotos/documentos: só admin/gerente.
- CPF, Renavam, placa, chassi, idade mínima e motivo de bloqueio são validados também no banco.
- Situação "locado" do veículo só muda dentro de uma operação de locação.
- Locações: leitura, cadastro e edição (antes da ativação) pela equipe ativa; **sem DELETE**.
  Parcelas, eventos e segmentos de veículo só são gravados pelas funções do banco. Situação,
  período e valores de locação em andamento só mudam pelas RPCs, que conferem o papel
  (renovação, aditamento, edição com motivo e cancelamento de locação em andamento:
  admin/gerente; locação
  simultânea do mesmo motorista: admin). Locações encerradas ou canceladas ficam congeladas.
- Autocadastro: contas criadas sem `app_metadata.role` (só a service role grava) nascem inativas,
  mesmo que o cadastro público do Auth esteja ligado por engano.
- Histórico por registro (`record_history`) disponível apenas para a equipe ativa.
- Financeiro: pagamentos, ajustes e movimentos de caução são **lidos só por admin/gerente** e
  gravados só pelas RPCs (que conferem o papel); não há UPDATE/DELETE pela API e nada é apagado
  (estorno com motivo, autor e data). Despesas e seus anexos: admin/gerente. Manutenção: equipe
  ativa registra e edita; cancelamento (com motivo) e remoção de anexos só admin/gerente;
  registro cancelado fica congelado. O operador vê a situação das parcelas, não os pagamentos.
- Exportações de relatórios (Excel/PDF) ficam registradas na auditoria (`report.exported`, com
  tipo, período e quantidade de linhas); as respostas usam `Cache-Control: private, no-store`.
- Contratos: leitura pela equipe ativa; contratos, versões, documentos e envios são gravados só
  pelas RPCs (sem INSERT/UPDATE/DELETE pela API). Modelos: só o administrador cria, edita
  rascunhos e publica; modelo publicado é imutável. Cancelamento de contrato: admin/gerente
  (assinado de locação em andamento: só admin). Contrato assinado congela as condições da locação.
- Integridade dos contratos: SHA-256 do original e do assinado gravado no registro; o download
  recalcula e recusa arquivo divergente (`contract.integrity_failed` na auditoria). Visualização e
  download de contrato também são auditados (`contract.viewed`, `contract.downloaded`).
- "Assinado" exige o PDF assinado no Storage, hash diferente do original e confirmação de que a
  assinatura foi conferida no validador oficial. Envio pelo WhatsApp nunca marca como assinado.
- Vistorias: leitura pela equipe ativa; criação, gravação, conclusão e cancelamento só pelas RPCs
  (sem INSERT/UPDATE/DELETE pela API). Fotos: inseridas/removidas pela equipe apenas enquanto a
  vistoria está em rascunho (trigger); concluída ou cancelada fica congelada. Cancelar vistoria
  concluída: admin/gerente, com motivo. Visualização e download do PDF auditados
  (`inspection.viewed`, `inspection.downloaded`).
- Testes: `supabase/tests/database/01_fundacao_rls.test.sql` (27), `02_cadastros.test.sql` (32), `03_locacoes.test.sql` (39), `04_financeiro.test.sql` (62), `05_contratos.test.sql` (56), `06_dashboard.test.sql` (22) e `07_vistorias.test.sql` (32).
- Tipos de veículo (`vehicle_types`): leitura pela equipe ativa; criação e alteração só por
  administrador e gerente (RLS); sem DELETE (desativação preserva o histórico); um tipo inativo não
  entra em veículo ou simulação nova (trigger). Só dados de classificação, nada pessoal.
- Simulações de locação: leitura e gravação só por administrador e gerente (RLS); cálculo na função
  `private.rental_simulation_metrics`, exposto pela visão `rental_simulation_results` (security_invoker,
  respeita a RLS de quem consulta) e pela prévia `rental_simulation_preview` (recusa outros papéis).
  A busca FIPE envia ao serviço externo apenas códigos de marca, modelo e ano (nenhum dado pessoal).

## Isolamento entre locadoras

- Uma locadora nunca vê dados de outra: política RESTRICTIVE `tenant_isolation` em todas as
  tabelas de negócio e `storage_tenant_isolation` no Storage, inclusive para funções
  `security definer` (dono `rt_definer`, sujeito às políticas).
- O mesmo CPF/placa pode existir em locadoras diferentes; cada uma tem sua própria numeração.
- `tenant_id` e `platform_admin` só em `app_metadata` (service role); o perfil não troca de locadora.
- Locadora com teste vencido, mensalidade além da carência ou suspensa fica sem acesso aos dados
  (só a tela de assinatura), e a mensageria deixa de enviar por ela. Nada é apagado.
- O painel da plataforma vê contagens e dados de cobrança das locadoras, não os cadastros de
  motoristas. O cadastro grava só o hash do IP (limite de tentativas), nunca o IP.
- Cobrança (Asaas): CPF/CNPJ, e-mail e celular de cobrança vão direto ao Asaas (operador de
  pagamento); o Rodatrampo guarda só o id do cliente e as faturas. A chave da API e o token do
  webhook ficam como segredos do Worker; o webhook confere o token em tempo constante e cada
  evento é processado uma vez. Só o administrador da locadora vê o link da fatura.
- E-mails (Resend, operador de envio): recebem só o e-mail dos administradores da locadora, o nome
  dela e dados da assinatura (valores, datas). Nenhum dado de motorista, contrato ou documento vai por
  e-mail automático. A chave do Resend é segredo do Worker e do SMTP do Supabase Auth; a tabela
  `tenant_emails` não é acessível pelo navegador (RLS sem políticas, só a service role).

- Pix nas mensagens: a página pública `/pix/{id}` mostra só o nome da locadora, a referência da
  parcela ("Parcela nº N · LOC-…"), valor, vencimento e o código Pix; nenhum nome, CPF ou telefone do
  motorista. O id é um UUID aleatório enviado apenas ao WhatsApp do motorista, o link expira em 30 dias,
  a página não é indexada e a leitura é feita por `pix_link` (a tabela `message_pix` não é legível
  por anônimos). A cobrança automática só é configurada por administrador/gerente, não usa texto livre
  e não reenvia a cobrança de parcela já quitada.

- Anúncios (Instagram @rodatrampo): condições do anúncio lidas pela equipe ativa e gravadas só por
  administrador e gerente (RLS; sem DELETE, o anúncio é pausado). Pedidos de publicação só pelas RPCs
  `listing_post_request`/`listing_post_cancel` (admin/gerente) e `platform_listing_*` (administração da
  plataforma, registradas em `platform_log`). A arte e a legenda levam só dados do veículo e da locadora
  (nome, logotipo e WhatsApp comercial), nunca do motorista. A foto vai a público: a tela orienta a usar
  foto sem pessoas e com a placa fora do quadro, e a plataforma revisa antes de publicar. O token do
  Instagram é segredo do Worker; a arte fica no bucket privado e o Instagram a baixa por URL assinada de 1 h.

- Motorista interessado (formulário público do anúncio): a página não tem sessão nem é indexada; o
  servidor valida tudo (Zod) antes de usar a service role, e as funções `driver_signup_info`,
  `driver_lead_create`, `driver_lead_submit` e `driver_lead_email_sent` só aceitam a service role. Limite de
  5 cadastros por hora por conexão (hash SHA-256 do IP com sal, nunca o IP) e campo-armadilha para robôs.
  O envio dos documentos usa URL assinada de um caminho gerado pelo servidor; a conclusão exige o token do
  envio (só o hash fica no banco) e confere tipo e tamanho reais no Storage. Dados e documentos
  (`driver_leads`, `driver_lead_files`, bucket privado `driver-leads`) são lidos só pelo **administrador**
  da locadora do anúncio (RLS + isolamento por locadora); gerente e operador não veem. Cadastros não
  concluídos são apagados em 2 dias. O consentimento (texto com o nome da locadora e data) fica gravado.
  O e-mail à locadora leva só o nome do motorista; o resto fica no sistema.

## Storage

| Bucket | Público | Leitura | Envio | Alteração/remoção |
| --- | --- | --- | --- | --- |
| drivers, vehicles | não | equipe ativa | equipe ativa | admin, gerente |
| inspections (`{vistoria}/{tipo}/{uuid}.jpg`) | não | equipe ativa | equipe ativa | só o servidor, ao remover foto de vistoria em rascunho; concluída é preservada |
| financial-documents (comprovantes, notas, boletos) | não | admin, gerente | admin, gerente | admin, gerente |
| contracts (`{locação}/{versão}/original.pdf` e `assinado-{uuid}.pdf`) | não | equipe ativa | equipe ativa | **ninguém** (originais e assinados são preservados; só o servidor remove envios recusados que não chegaram a ser registrados) |
| branding | sim (logotipo) | público | admin | admin |

Arquivos privados são exibidos somente por **URL assinada temporária**. Tipos e tamanhos
permitidos são restringidos no próprio bucket.

## Credenciais

- `SUPABASE_SERVICE_ROLE_KEY` só existe no servidor (`src/lib/env.server.ts`, `server-only`);
  é usada apenas para criar/convidar/bloquear usuários, sempre após `requirePermission`.
- Nenhum segredo no código; `.env.example` documenta as variáveis.
- WhatsApp: `WHATSAPP_ACCESS_TOKEN` e demais variáveis só no servidor (`src/lib/integrations/whatsapp`,
  `server-only`); o token nunca vai para o navegador nem para o banco. O texto de erro do provedor
  gravado em `whatsapp_messages` não contém o token.
- Mensageria: a chave de serviço também é usada no servidor (a) pelo processador da fila
  (`src/modules/messages/dispatcher.ts`), chamado por Server Action com permissão ou pela rota
  `/integracoes/mensagens/processar`, que exige o cabeçalho `x-vetta-cron` = `MESSAGING_CRON_SECRET`
  (comparação em tempo constante); e (b) pelo webhook `/integracoes/whatsapp/webhook`, que só aceita
  corpo assinado com `WHATSAPP_APP_SECRET` (HMAC-SHA256 em X-Hub-Signature-256). As duas rotas são
  públicas no proxy, mas sem segredo respondem 401/503. As funções `messaging_*` são executáveis só
  pela service role. A URL e o segredo do processador ficam no Supabase Vault, não em tabela.
- Manual do teste: endereço de e-mail do responsável enviado ao Resend apenas para entregar o material prometido. O PDF fica no bucket privado `trial-materials`, inacessível a clientes anônimos/autenticados; a fila `private.trial_manual_deliveries` só é operada por RPCs da service role. Chave do Resend fica no Worker; logs não incluem destinatário nem resposta bruta do provedor. O registro é excluído junto à locadora.
- Asaas da locadora: a chave da API é colada pelo administrador, conferida no Asaas e guardada no
  Supabase Vault (só os 4 últimos caracteres aparecem na tela); `asaas_tenant_credentials` só executa com
  a service role. O webhook de cada locadora exige o cabeçalho `asaas-access-token`, comparado em tempo
  constante com o SHA-256 guardado (o token em si não é armazenado). Ao desconectar, as cobranças
  pendentes são canceladas, o webhook é removido e a chave é apagada do Vault (também ao excluir a locadora).
  Para gerar a cobrança, nome, CPF, e-mail e celular do motorista vão para a conta do Asaas **da própria
  locadora** (controladora dos dados), com as notificações do Asaas desligadas.
- Senhas: apenas no Supabase Auth (mín. 8 caracteres, maiúsculas, minúsculas e números).
- Cabeçalhos de segurança em `next.config.ts` (HSTS, nosniff, frame DENY, Permissions-Policy).

## LGPD (dados de motoristas — a partir da Fase 2)

- Base legal principal: execução de contrato (art. 7º, V) e cumprimento de obrigação legal.
- Minimização: coletar apenas o necessário para locação, cobrança e responsabilidade de trânsito.
- Documentos pessoais apenas em buckets privados; caminho `{id_do_motorista}/{tipo}/{uuid}`
  (sem nome ou CPF no caminho). Cada listagem de documentos do motorista grava
  `driver_documents.viewed` na auditoria.
- A senha Gov.br do motorista nunca é solicitada nem armazenada; o motorista assina no portal
  oficial e devolve o PDF.
- Contratos ficam no bucket privado `contracts`, sem nome ou CPF no caminho; nunca há URL pública.
  O contrato traz cláusula de tratamento de dados (art. 7º, II, V e VI; art. 18 da LGPD).
- Mensagem pelo WhatsApp: só o PDF do contrato do próprio motorista, para o número cadastrado.
- **Retenção (proposta, validar com o jurídico)**: contratos e dados financeiros pelo prazo
  prescricional aplicável (mín. 5 anos após o encerramento); documentos de motoristas sem
  locação, descartados após 12 meses de inatividade; auditoria, 5 anos.
- Direitos do titular (acesso, correção, eliminação quando cabível) atendidos pelo administrador.
- Fotos de vistoria: só do veículo (orientar a não fotografar pessoas ou documentos pessoais do
  motorista); bucket privado, URL assinada temporária, sem nome ou CPF no caminho.
- **Aparelho (PWA)**: o service worker não guarda telas, dados, PDFs, documentos nem fotos; ao sair
  da conta nada sensível permanece em cache. A página offline não contém dados.
- **Mensagens (WhatsApp)**: envio só para o número cadastrado do motorista. Mensagem iniciada pela
  empresa só por modelo aprovado pela Meta; texto livre só nas 24 h seguintes à última mensagem do
  motorista (regra no banco). Envie apenas a quem autorizou receber mensagens (registre o
  consentimento no cadastro); quem responde SAIR/PARAR/PARE/STOP/CANCELAR, ou é marcado pela equipe
  na aba Mensagens, fica com `drivers.whatsapp_opt_out_at` e não recebe disparos (o registro aparece
  no histórico como falha com o motivo). Bloqueados não recebem. Mídia recebida (fotos, áudios,
  documentos) **não é baixada nem guardada**: só o rótulo "[imagem]" etc. e a legenda. Mensagens de
  números não cadastrados ficam registradas sem vínculo. Não envie dados sensíveis (CPF, CNH,
  endereço) em modelos. **Retenção (proposta)**: mensagens por 2 anos, ou enquanto houver locação ou
  cobrança relacionada.
- Dados de demonstração (`pnpm db:demo`) só podem ser criados no banco local e levam "(DEMO)".
