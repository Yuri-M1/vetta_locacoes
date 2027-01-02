# Plano de fases

| Fase | Escopo | Status |
| --- | --- | --- |
| 1 — Fundação | Projeto, Supabase, autenticação, papéis, layout, identidade visual, migrations iniciais | ✅ Concluída |
| 2 — Cadastros | Motoristas, veículos, fotos e documentos, categorias de manutenção | ✅ Concluída |
| 3 — Operação | Locações, disponibilidade, recorrência de cobranças, histórico | ✅ Concluída |
| 4 — Financeiro | Contas a receber, recebimentos, manutenção, despesas, cauções, relatórios | ✅ Concluída |
| 5 — Contratos | Modelos, PDF, WhatsApp, fluxo Gov.br, documentos assinados | ✅ Concluída |
| 6 — Dashboard | Indicadores, gráficos, rentabilidade por veículo, filtros, alertas | ✅ Concluída |
| 7 — Vistorias e acabamento | Vistorias, relatórios, service worker/offline, testes completos | ✅ Concluída |

---

## Fase 1 — Fundação (relatório)

### Implementado
- Next.js 16.5 + TypeScript estrito + Tailwind 4 + shadcn/ui (Radix), ajustado para toque.
- Identidade Vetta: tokens centralizados, fontes Archivo / IBM Plex, logotipo vetorial, ícones do PWA.
- Supabase local (Docker) com Auth em pt-BR (templates de e-mail), cadastro público desligado.
- Autenticação: login, recuperação e redefinição de senha (link `token_hash`), logout,
  conta desativada, proteção de rotas (proxy + páginas + RLS).
- Papéis admin / gerente / operador com matriz de permissões e RLS.
- Shell responsivo: navegação inferior (6 itens) + aba "Mais" no celular; barra lateral no desktop.
- Configurações: dados da empresa (CNPJ alfanumérico, CEP com ViaCEP, Pix, banco, encargos,
  logotipo), usuários (convite por e-mail ou senha provisória, papel, desativação com bloqueio de
  login) e Meu perfil (dados e senha).
- Painel com checklist real de configuração inicial.
- Manifesto PWA (instalável); service worker e modo offline ficam para a Fase 7.
- Módulos das fases seguintes aparecem no menu com aviso explícito da fase de entrega
  (sem dados simulados nem botões sem ação).

### Migrations
- `20261220000100_fundacao.sql`: `profiles`, `company_settings`, `audit_logs`, `notifications`,
  enum `app_role`, funções de segurança (`private.*`), triggers de perfil/auditoria, 6 buckets e políticas.

### Testes
- Unitários (Vitest): 32 — CPF, CNPJ (incl. alfanumérico), telefone, CEP, BRL, datas/fuso,
  permissões, redirecionamento seguro, schemas.
- Banco (pgTAP): 24 — RLS por papel, escalonamento de privilégio, último admin, auditoria.
- E2E (Playwright, celular 360px e desktop): 25 aprovados + 1 exclusivo do celular — login/logout, recuperação de senha via e-mail
  real (Mailpit), permissões, navegação sem erros de console nem rolagem horizontal, alvos de
  toque ≥ 44px, dados da empresa, criação e desativação de usuário.

### Problemas identificados / pendências
- Logotipo oficial em vetor não foi fornecido; usada reconstrução fiel (ver docs/marca).
- Política de retenção documental proposta precisa de validação jurídica.
- WhatsApp e Gov.br dependem de credenciais (Fase 5).

---

## Fase 2 — Cadastros (relatório)

### Implementado
- **Motoristas**: cadastro em 4 etapas (dados pessoais, contato/endereço com ViaCEP, CNH,
  profissional), CPF validado no cliente e no banco, idade mínima de 18 anos, CNH com categoria,
  validade e EAR, aplicativos utilizados, situação (em análise, ativo, inativo, bloqueado — bloqueio
  exige motivo). Lista com busca por nome (sem acento) ou CPF, filtros por situação e CNH
  vencida/vencendo, paginação; cartões no celular, tabela no desktop. Detalhe com Ligar, WhatsApp,
  Editar, Excluir (lógico) e abas Dados, Documentos, Locações, Financeiro, Contratos e Histórico.
- **Veículos**: cadastro em 3 etapas com placa antiga/Mercosul, Renavam (dígito verificador),
  chassi, ano/modelo coerente, quilometragem, licenciamento, IPVA, seguro, aquisição (valor em BRL).
  Situação "locado" é exclusiva das locações (bloqueada no banco). Lista com busca por placa (com ou
  sem hífen), marca ou modelo; filtros por situação e documentos vencidos/vencendo. Detalhe com
  abas Informações, Fotos (com legenda), Locações, Manutenção, Financeiro, Documentos e Histórico.
- **Fotos e documentos**: câmera (`capture`) ou galeria/PDF, compressão no aparelho (JPEG até
  1920 px + miniatura), envio direto ao bucket privado, registro validado no servidor (caminho,
  existência do objeto), URLs assinadas de 10 min, visualização em tela cheia com gestos, versões
  anteriores preservadas, remoção só por admin/gerente, acesso a documentos pessoais auditado.
- **Categorias de manutenção**: 18 categorias iniciais, criação/edição (nome único sem diferenciar
  acento), intervalos em km/meses para alertas preventivos, ativar/desativar; operador só consulta.
- **Alertas de vencimento**: antecedência configurável em Configurações → Dados da empresa
  (padrão 30 dias); selos em listas, detalhes e painel.
- **Painel**: números reais da frota (total, disponíveis, locados, em manutenção, ocupação),
  motoristas ativos/em análise, lista de vencimentos (CNH, licenciamento, IPVA, seguro) e atalhos.
- **Histórico por registro**: RPC `record_history` sobre a auditoria (cadastro, alterações de
  campos, mudança de situação, envio/remoção de arquivos, autor e data).

### Migrations
- `20261221000100_cadastros.sql`: extensões `unaccent`/`pg_trgm`; funções
  `private.normalize_search`, `is_valid_cpf`, `is_valid_renavam`, `stamp_and_guard_soft_delete`,
  `validate_driver`, `guard_vehicle_status`; tabelas `drivers`, `driver_documents`, `vehicles`,
  `vehicle_photos`, `vehicle_documents`, `maintenance_categories` (RLS, auditoria, índices
  trigram, únicos parciais ignorando excluídos); `company_settings.expiry_alert_days`;
  RPC `public.record_history`.
- `20261221000200_contas_sem_papel_inativas.sql`: contas criadas sem papel definido pelo servidor
  (autocadastro) nascem inativas; a primeira atribuição de papel pela service role as ativa.
- `supabase/seed.sql`: 5 motoristas e 5 veículos marcados **(DEMO)**, apenas para o ambiente local.

### Testes
- Unitários: 48 (16 novos: placa, Renavam, chassi, CNH, vencimentos, schemas de motorista, veículo
  e categoria).
- Banco (pgTAP): 59 (35 novos — 3 de autocadastro na fundação e 32 de cadastros: validações, RLS por papel e usuário inativo, exclusão lógica,
  registro excluído congelado, reutilização de placa após exclusão, status "locado", caminho de
  arquivo, remoção de documentos, categorias, histórico).
- E2E: 33 aprovados + 1 exclusivo do celular — cadastro de motorista em etapas com envio de
  documento e visualização em tela cheia, busca e filtros, cadastro de veículo com foto e legenda,
  busca por placa, exclusão lógica, CRUD de categorias, restrições do operador.

### Problemas identificados e corrigidos
- Placa e chassi com caracteres a mais eram aceitos (o corte de tamanho acontecia antes da
  validação); Renavam `00000000000` passava no dígito verificador. Corrigidos no TS e no banco.
- Funções de módulos `'use client'` chamadas em páginas do servidor (iniciais do avatar, valores
  do formulário de edição) quebravam a tela; movidas para módulos comuns.
- Formulário em etapas: campo com erro só revalidava ao perder o foco, e o botão "Continuar" se
  deslocava no toque. Agora revalida a cada alteração.
- Busca das listas: o texto digitado navegava com parâmetros antigos e desfazia um filtro clicado
  logo em seguida. Corrigido.
- O projeto Supabase em nuvem está com cadastro público ligado (padrão de projetos novos). Como
  defesa no banco, contas sem papel definido pelo servidor agora nascem inativas.

### Pendências
- ~~Abas Locações~~ (entregue na Fase 3), Financeiro, Manutenção e Contratos exibem o aviso da fase de entrega (4 e 5).
- ~~Migrations na nuvem~~: aplicadas em 20/12/2026.

---

## Fase 3 — Operação (relatório)

### Implementado
- **Locações** (`/locacoes`): cadastro em 3 etapas (motorista e veículo; período e valores;
  condições), atalhos de prazo (30 dias, 90 dias, 6 meses, 1 ano), periodicidade semanal ou mensal, aluguel,
  taxas e desconto por período, caução (controlada à parte), forma de pagamento, franquia de km com
  valor do km excedente e políticas de manutenção, combustível e seguro. Prévia das parcelas
  calculada **pelo banco** enquanto se digita. Pode começar a partir do motorista ou do veículo
  (`?motorista=` / `?veiculo=`).
- **Ciclo de vida**: pré-cadastro → ativa (entrega do veículo com km) → suspensa/retomada →
  encerrada ou cancelada. Operações: ativar, editar (só antes da ativação), suspender, retomar,
  trocar veículo, renovar, aditamento, encerrar e cancelar. Renovação, aditamento e cancelamento
  de locação em andamento: só administrador e gerente.
- **Disponibilidade** (no banco): um veículo só pode estar em uma locação aberta; um motorista
  também, salvo autorização do administrador (locação simultânea). Exige motorista não bloqueado
  ou inativo; a ativação exige motorista ativo, CNH válida e veículo disponível. O veículo fica
  "Locado" na ativação e volta à situação escolhida na devolução (disponível, manutenção,
  indisponível). Motorista ou veículo com locação aberta não pode ser excluído.
- **Recorrência de cobranças**: parcelas geradas na ativação a partir do primeiro vencimento;
  dias antes dele formam um período inicial proporcional; mensal ancorado no dia (31 → último dia
  do mês, sem "escorregar"); último período proporcional. Renovação recria a parcela final;
  aditamento substitui as parcelas em aberto a partir de um período (pode mudar a periodicidade);
  encerramento antecipado cancela as futuras e torna proporcional a atual; devolução depois do
  término previsto estende a cobrança. Parcelas nunca são apagadas (ficam "canceladas" com motivo).
- **Km excedente**: no encerramento, franquia = km por período × soma das frações cobradas; o
  excedente vira uma conta a receber própria. A prévia do encerramento mostra o efeito antes.
- **Troca de veículo**: segmentos de uso por veículo (datas e km de entrega/devolução); as
  parcelas futuras passam a apontar para o veículo em uso.
- **Histórico de locações**: linha do tempo de eventos (quem, quando, o quê) no detalhe; aba
  Locações no motorista e no veículo (inclui locações em que o veículo foi usado antes de uma
  troca); selo "Reservado em locação" no veículo com locação em pré-cadastro.
- **Painel**: locações em andamento e aguardando ativação, parcelas vencidas sem pagamento,
  locações terminando (ou com término já passado) e atalho "Nova locação".

### Migrations
- `20261222000100_locacoes.sql`: enums; tabelas `rentals`, `rental_vehicles`, `rental_events`,
  `receivables` (RLS, auditoria, `updated_at`, sem DELETE; escrita nas três últimas só por
  funções); índices únicos parciais de disponibilidade; trigger `guard_rental`; funções
  `private.rental_schedule`, `generate_rent_receivables`, `extend_rental`, `rental_close_calc`,
  `fmt_int`; RPCs `rental_schedule_preview`, `rental_activate`, `rental_suspend`, `rental_resume`,
  `rental_renew`, `rental_amend`, `rental_change_vehicle`, `rental_close_preview`,
  `rental_close`, `rental_cancel`. Aplicada no Supabase em nuvem em 20/12/2026.

### Testes
- Unitários: 64 (16 novos: número da locação, recorrência, limite do primeiro vencimento com fim
  de mês, situação da parcela, schemas de locação, encerramento e aditamento).
- Banco (pgTAP): 98 (39 novos: cronograma semanal/mensal e proporcional, RLS por papel,
  disponibilidade, ativação, suspensão, renovação, aditamento com troca de periodicidade, troca de
  veículo, encerramento antecipado e tardio, km excedente, cancelamento, cobertura contínua das
  parcelas após renovação e aditamento).
- E2E: 37 aprovados + 1 exclusivo do celular (2 novos cenários × 2 telas): ciclo completo com
  prévia, validação do primeiro vencimento e da km, ativação, parcelas vencidas, troca de veículo,
  encerramento com km excedente, busca/filtro e aba do motorista; operador ativa e suspende mas
  não vê renovar/aditamento.

### Problemas identificados e corrigidos
- Aditamento de mensal para semanal violava uma restrição do primeiro vencimento; a regra passou
  para o trigger e só vale no cadastro/pré-ativação.
- Contagem de parcelas no teste dependia da data de execução (3 meses = 89 a 92 dias); ajustado.
- O arquivo de credenciais da nuvem se chamava `.env.production`, que o `next build`/`next
  start` e os testes E2E carregam sozinhos (risco de gravar dados de teste na produção se faltasse
  o `.env.local`). Renomeado para `.env.nuvem`.

### Pendências
- ~~Registro de pagamentos, recibos, juros/multa e cauções~~: entregue na Fase 4.
- Geração do contrato da locação (regra 6 da especificação): Fase 5. As situações "aguardando
  contrato/assinatura" já existem no banco.
- Nuvem: desativar o cadastro público no painel do Supabase e criar o primeiro administrador.

---

## Fase 4 — Financeiro (relatório)

### Implementado
- **Contas a receber** (`/financeiro/receber`): parcelas com filtros (vencidas, a vencer em 7 dias,
  em aberto, pagas, canceladas) e busca por motorista, placa ou número da locação. Cartões no
  celular, tabela no desktop. Valor atualizado, recebido e saldo calculados no banco.
- **Recebimentos** (`/financeiro/parcelas/[id]`): pagamento total ou parcial, com data (nunca
  futura), forma de pagamento e identificação. Multa e juros **sugeridos pelo banco** a partir das
  condições da locação (multa % única; juros % ao mês, pró-rata por dia) e da tolerância de
  Configurações > Empresa; a pessoa pode ajustar. Desconto exige motivo. Pagamento acima do saldo é
  recusado. Ajustes avulsos (desconto, juros, multa) com motivo. **Estorno** de recebimento ou
  ajuste com motivo: nada é apagado; o estorno de um recebimento também estorna a multa, os juros e
  o desconto lançados junto. Tudo entra no histórico da locação.
- **Recibos** (`/financeiro/recebimentos/[id]`): numeração sequencial, valor por extenso, dados da
  empresa, impressão pelo navegador (papel branco) e **PDF** (`/pdf`). Recibo de recebimento
  estornado aparece marcado como sem validade. Comprovantes (Pix, boleto) anexados no recibo.
- **Condições de atraso na locação**: multa (0–20%) e juros de mora (0–10% ao mês) gravados na
  locação, pré-preenchidos com os padrões da empresa; não mudam depois da ativação.
- **Cauções** (`/financeiro/caucoes` e aba "Caução" da locação): recebimento (até o valor
  contratado), desconto/retenção com justificativa e devolução (até o saldo), com estorno. Caução
  **nunca** entra na receita; aparece à parte nos demonstrativos.
- **Manutenção** (`/manutencao`): registro preventivo/corretivo com veículo, categoria, data, km,
  oficina, mão de obra, peças, situação do pagamento (pago/a pagar), locação vinculada (só locações
  em que o veículo estava) e fotos, notas fiscais e comprovantes. A km informada atualiza o
  veículo (nunca reduz). Custos por categoria no período. **Alertas preventivos** por km (margem de
  1.000 km) e por prazo (dias de alerta da empresa) no módulo, no veículo (aba Manutenção, com
  "sem registro" e "em dia") e no painel. Cancelamento com motivo só por admin/gerente.
- **Despesas operacionais** (`/financeiro/despesas`): seguro, IPVA, licenciamento, rastreador,
  administração e outras; por veículo ou da operação geral; competência, vencimento, pagamento,
  cancelamento com motivo e anexos.
- **Visão geral** (`/financeiro`): receita contratada (competência), recebido (caixa), em aberto,
  vencido e inadimplência; demonstrativo de competência (aluguéis, km excedente, juros/multa,
  descontos, manutenção, resultado de locação, outras despesas, resultado geral) e de caixa;
  cauções fora do resultado; listas de vencidas e a vencer. Filtro de período (mês, mês anterior,
  30/90 dias, ano, 12 meses, personalizado).
- **Relatórios** (`/relatorios`): resumo competência × caixa, resultado por veículo, contas a
  receber, recebimentos, despesas (manutenção + operacionais), manutenção por categoria e cauções,
  com filtros de período, veículo, motorista, nº da locação, categoria e situação. Exportação
  **Excel** (exceljs) e **PDF** (pdfkit) com os mesmos filtros; cada exportação fica na auditoria.
- **Abas novas**: Financeiro no veículo (resultado dos últimos 12 meses) e no motorista (resumo e
  parcelas em aberto), visíveis só para admin/gerente. Aba Cobranças da locação com recebido, saldo
  e acesso à parcela.
- **Painel**: "Financeiro do mês" (admin/gerente) e alertas de manutenção preventiva.

### Migrations
- `20261223000100_financeiro.sql`: enums de ajuste, conta a pagar, categoria de despesa,
  movimento de caução e tipos de arquivo; colunas `late_fine_percent`/`late_interest_percent` em
  `rentals` (congeladas após a ativação); `receivables` com `updated_amount`/`balance_amount`
  gerados, `paid_at` e situação derivada por trigger; tabelas `payments` (recibo numerado),
  `receivable_adjustments`, `deposit_movements`, `maintenance_records`, `maintenance_files`,
  `expenses`, `expense_files`, `payment_files` (RLS, auditoria, `updated_at`, sem DELETE nos
  lançamentos financeiros); view `rental_deposits`; RPCs `receivable_late_charges`,
  `receivable_pay`, `receivable_adjust`, `payment_reverse`, `adjustment_reverse`,
  `deposit_register`, `deposit_reverse`, `maintenance_alerts`, `finance_summary`,
  `finance_by_vehicle`, `maintenance_by_category`; políticas do bucket `financial-documents`
  restritas a admin/gerente. Aplicada na nuvem em 20/12/2026.

### Testes
- Unitários: 83 (19 novos: valor por extenso, períodos, situação da parcela parcialmente paga e
  vencida, schemas de recebimento, ajuste, estorno, caução, despesa e manutenção, filtros e
  formatação de relatórios).
- Banco (pgTAP): 160 (62 novos em `04_financeiro.test.sql`): juros/multa e tolerância, pagamento
  parcial, acima do saldo, data futura, quitação, desconto com motivo, estornos em cascata,
  bloqueio de escrita direta, operador sem acesso a pagamentos, regras da caução, manutenção
  (km, locação vinculada, cancelamento, congelamento), alertas, storage financeiro, despesas e
  conferência numérica do resumo (competência × caixa).
- E2E: 43 aprovados + 1 exclusivo do celular (3 cenários novos × 2 telas): recebimento com
  multa/juros sugeridos, recibo, PDF, estorno e caução; despesa, pagamento, relatório na tela e
  exportação Excel/PDF; operador registra manutenção (km atualizada) mas não cancela nem acessa o
  financeiro. Navegação do administrador inclui as novas telas, sem rolagem horizontal.

### Problemas identificados e corrigidos
- Nomes de índice e de restrição colidiam com os da Fase 3 e com os gerados automaticamente pelo
  PostgreSQL; renomeados.
- O PostgREST não compara duas colunas: a view de cauções ganhou `to_receive` e os dados do
  motorista/veículo para filtros e listas.
- Rodapé do PDF criava páginas em branco (escrita abaixo da margem); corrigido.
- Mensagem de pagamento acima do saldo somava o próprio pagamento recusado em "já pago"; agora
  mostra o saldo disponível já com juros, multa e desconto.
- "Quitada em" mostrava o dia anterior às 21h (data tratada como horário UTC); corrigido.
- Recibo impresso saía com o tema escuro; impressão agora usa papel branco.

### Pendências
- Nuvem: desativar o cadastro público e criar o primeiro administrador (e-mail pendente).

---

## Fase 5 — Contratos (relatório)

### Implementado
- **Geração automática**: ao cadastrar uma locação, o sistema gera o contrato em PDF com os dados
  reais do motorista, do veículo, da locação e da empresa (Configurações > Empresa). Se faltar
  algum dado obrigatório (dados da empresa, endereço do motorista), a locação é salva, nada é
  inventado e a aba Contrato lista o que falta. Ao editar uma locação ainda não iniciada, uma nova
  versão é gerada quando algum dado do contrato muda; a anterior fica como "Substituída".
- **PDF** (pdfkit): logotipo Vetta, identificação da empresa, número `CTR-000012` (mesmo número
  da locação) e versão, quadro-resumo, 26 cláusulas, data de emissão, campos de assinatura da
  locadora, do locatário e de duas testemunhas, instruções gov.br e rodapé com número, versão,
  modelo e data/hora. Modelo ainda não revisado por advogado sai com "Minuta-modelo pendente de
  revisão jurídica" no rodapé.
- **Armazenamento e integridade**: original no bucket privado `contracts`
  (`{locação}/{versão}/original.pdf`), com SHA-256 e tamanho registrados. O download
  (`/contratos/documentos/[id]`) recalcula o hash e recusa arquivo divergente; cada visualização,
  download ou falha de integridade fica na auditoria.
- **Situações** (espelhadas na locação antes da ativação): Documento gerado → Enviado pelo
  WhatsApp / Aguardando assinatura → Assinado; Cancelado; Substituído por nova versão. Locação:
  "Contrato gerado", "Aguardando assinatura", "Contrato assinado".
- **WhatsApp** (`src/lib/integrations/whatsapp/`): camada independente do provedor, com a
  WhatsApp Business Cloud API (Meta): envio do PDF como mídia e mensagem por modelo aprovado
  (cabeçalho de documento; nome do motorista e nº do contrato) ou documento com legenda. Mensagem
  personalizada com instruções de assinatura; data, hora, destinatário e id da mensagem
  registrados; falhas do provedor ficam registradas sem mudar a situação. **Sem credenciais o
  botão fica desativado e nada é simulado**; a equipe pode enviar pelo celular (link wa.me com a
  mensagem pronta) e **registrar a entrega manual**.
- **Assinatura gov.br**: orientações na tela e na mensagem (assinador.iti.br, conta prata/ouro,
  validar.iti.gov.br). Upload do PDF assinado direto do navegador ao bucket privado; o servidor
  confere que é PDF, procura a assinatura digital (`/ByteRange` + `/Sig`/PKCS#7/CAdES), calcula o
  SHA-256 e recusa arquivo idêntico ao original. A equipe confirma que conferiu a assinatura no
  validador oficial; contrato assinado à mão e digitalizado exige confirmação explícita. Só então
  a situação passa a Assinado. A senha gov.br nunca é pedida. Interface `SignatureProvider`
  preparada para a futura API de assinatura do gov.br (OAuth 2.0), sem implementação simulada.
- **Original e assinado** preservados e acessíveis (ver e baixar) na aba Contrato da locação, na
  aba Contratos do motorista e na lista `/contratos` (filtros por situação e busca).
- **Regras**: contrato assinado bloqueia mudança das condições da locação (é preciso cancelar o
  contrato); cancelamento com motivo por admin/gerente (assinado de locação em andamento: só
  admin); locação cancelada cancela o contrato; opção "Exigir contrato assinado para ativar"
  (Configurações > Contratos); o diálogo de ativação avisa quando o contrato não está assinado.
- **Configurações > Contratos e integrações** (admin): modelos versionados (publicado é imutável),
  rascunho com editor de cláusulas, lista de campos `{{grupo.campo}}`, validação de campos
  desconhecidos, prévia em PDF com dados de exemplo (marcada como sem valor contratual),
  publicação com declaração de revisão jurídica; situação do WhatsApp e da assinatura eletrônica.
- **Minuta-modelo v1**: 26 cláusulas baseadas no Código Civil (arts. 565 a 578), no CTB (art. 257)
  e na LGPD (arts. 7º e 18). **Não é parecer jurídico** — precisa de revisão de advogado antes do
  uso comercial.

### Migrations
- `20261224000100_contratos_enums.sql`: situação de locação `contrato_assinado` e evento
  `contrato` (separada: valor novo de enum não pode ser usado na mesma transação).
- `20261224000200_contratos.sql`: `company_settings.require_signed_contract`; enums
  `contract_status`, `contract_document_kind`, `contract_delivery_channel`; tabelas
  `contract_templates` (versões, publicado imutável, um atual), `contracts` (um por locação),
  `contract_versions` (fotografia dos dados usados no PDF), `contract_documents` (SHA-256) e
  `whatsapp_messages`, com RLS (leitura pela equipe; escrita só pelas RPCs; modelos: admin),
  auditoria e `updated_at`; RPCs `contract_register_generated`, `contract_register_delivery`,
  `contract_log_whatsapp_failure`, `contract_register_signed`, `contract_cancel`,
  `contract_template_publish`, `contract_template_new_draft`; `rental_activate` e índices de
  disponibilidade atualizados; triggers de bloqueio por contrato assinado e de cancelamento junto
  com a locação; modelo v1 semeado.

### Testes
- Unitários: 98 (15 novos): campos do modelo, campos desconhecidos/malformados, o modelo v1 da
  migration só usa campos conhecidos e é preenchido sem lacunas, valores formatados (moeda por
  extenso, prazo, vencimento, foro), dados faltantes, detecção de assinatura em PDF e o formato
  das chamadas à API do WhatsApp (mídia + modelo, documento com legenda, erros).
- Banco (pgTAP): 216 (56 novos em `05_contratos.test.sql`): RLS, modelos (imutável, rascunho
  único, validação, publicação só por admin), geração (caminho, arquivo no Storage, versão
  esperada, número da locação), envio (WhatsApp exige confirmação do provedor, falha registrada,
  entrega manual), substituição de versão, assinatura (confirmação, hash diferente do original,
  data), bloqueio de condições, exigência de assinatura na ativação e cancelamentos.
- E2E: 48 aprovados + 2 pulados de propósito (3 cenários novos): locação gera contrato, WhatsApp
  desativado sem credenciais, PDF servido com hash, entrega manual, upload do assinado e ativação;
  gerente gera, substitui e cancela; editor de modelos com validação e prévia.

### Problemas identificados e corrigidos
- O número do contrato precisa estar no PDF antes do registro: passou a ser o número da locação, e
  a RPC confere a versão impressa (geração simultânea é recusada).
- Duas chaves estrangeiras entre contratos e versões tornavam as consultas ambíguas; consultas
  com o nome da chave.
- "Foro da comarca de Comarca de…": o foro cadastrado é normalizado.
- Data mínima da assinatura era calculada em UTC; agora no fuso de Brasília.

### Pendências
- Revisão jurídica da minuta e publicação de nova versão marcada como revisada.
- Credenciais do WhatsApp Business (Meta) e modelo de mensagem aprovado (ver `implantacao.md`).
- ~~Aplicar `20261224000100` e `20261224000200` no Supabase em nuvem~~ — aplicadas em 20/12/2026.
- Nuvem: desativar o cadastro público e criar o primeiro administrador (e-mail pendente).

---

## Fase 6 — Dashboard (relatório)

### Implementado
- **Contadores da frota** (situação de hoje): total, disponíveis, locados (ocupação), em
  manutenção, motoristas ativos e **contratos aguardando assinatura**.
- **Filtros globais** sincronizados com a URL: período (este mês, mês anterior, últimos 3 e 6
  meses, este ano, personalizado), veículo ("Toda a frota" ou um veículo) e motorista. Indicadores,
  gráficos, ranking e alertas respondem aos filtros; os contadores do topo são sempre a frota
  inteira (situação atual, não dependem do período).
- **7 indicadores financeiros** (admin e gerente): receita bruta contratada, receita recebida,
  contas a receber, despesas de manutenção, outras despesas operacionais, resultado operacional e
  inadimplência; demonstrativos **por competência e por caixa** lado a lado; cauções à parte.
- **6 gráficos** (Recharts), cada um com tooltip e **visão em tabela** (acessibilidade): evolução
  mensal das receitas (contratada × recebida), evolução das despesas (manutenção + operacionais),
  receita × manutenção, inadimplência por mês, rentabilidade por veículo (barras divergentes) e
  distribuição das despesas por categoria. Paleta própria validada para o tema escuro (contraste,
  daltonismo); cada série tem sempre a mesma cor. Com período menor que 3 meses, os gráficos de
  evolução mostram os 6 meses até o fim do período (indicado no subtítulo).
- **Resultado por veículo**: ranking com modelo, placa, receita, manutenção, despesas, resultado
  líquido operacional e margem %; cada linha abre o demonstrativo do veículo no mesmo período
  (a aba Financeiro do veículo agora tem filtro de período). Atalho para exportar o relatório.
- **Alertas**: pagamentos atrasados (valores só para admin/gerente), contratos (locações)
  próximos do vencimento, vencimentos de CNH, seguro, IPVA e licenciamento, veículos em
  manutenção/indisponíveis, veículos disponíveis para locação e manutenção preventiva.
- Operador vê contadores e alertas, sem valores financeiros (o banco também recusa as consultas).

### Migrations
- `20261225000100_dashboard.sql`:
  - `finance_monthly(de, até, veículo, motorista)`: série mensal calculada mês a mês por
    `finance_summary` — os meses somam exatamente o resumo do período (sem dupla contagem);
    inadimplência do mês = saldo hoje em atraso das parcelas que venceram nele.
  - `finance_by_vehicle` recriada com filtros de veículo e motorista e coluna `margin`
    (os relatórios continuam chamando com dois parâmetros).
  - `expense_distribution(de, até, veículo, motorista)`: manutenção e despesas operacionais por
    categoria (competência).
  - Todas exigem perfil financeiro (`private.require_finance`) e não executam para `anon`.

### Testes
- Unitários: 103 (5 novos): períodos de 3/6 meses, restrição de períodos do dashboard, meses
  entre datas, rótulos e janela dos gráficos.
- Banco (pgTAP): 238 (22 novos em `06_dashboard.test.sql`): segurança (operador e anon),
  série mensal igual ao resumo, caução fora da receita, inadimplência, mês futuro sem taxa,
  filtros de veículo e motorista (sem despesas operacionais), margem, ranking e distribuição.
- E2E: 52 aprovados + 2 pulados de propósito (2 cenários novos, celular e desktop): indicadores,
  troca de período na URL, gráfico ↔ tabela, filtros de veículo e motorista, ranking abrindo o
  demonstrativo no mesmo período, limpar filtros; operador sem valores financeiros.
- Conferência visual (360 px e desktop): sem erros no console e sem rolagem horizontal.

### Problemas identificados e corrigidos
- Valores em R$ quebravam linha nos cards de 2 colunas a 360 px: fonte menor e sem quebra.
- Rótulos do eixo em "R$ mil" quebravam em duas linhas: eixo mais largo.
- Títulos dos alertas não eram cabeçalhos semânticos: agora `h3` (leitores de tela).

### Pendências
- ~~Aplicar `20261225000100_dashboard.sql` no Supabase em nuvem~~ (aplicada no início da Fase 7).
- Itens anteriores: desativar o cadastro público na nuvem, criar o primeiro administrador,
  trocar a senha do banco, credenciais do WhatsApp e revisão jurídica da minuta.

---

## Fase 7 — Vistorias e acabamento (relatório)

### Implementado
- **Vistorias de entrega e devolução** (`/vistorias`, aba **Vistorias** na locação):
  - Iniciadas pela locação (entrega antes da ativação ou com a locação em andamento; devolução com
    a locação ativa, suspensa ou recém-encerrada). Uma vistoria válida por locação, veículo e tipo.
  - Tela guiada para o celular: data e hora, quilometragem (entrega já vem com a km do veículo),
    combustível em oitavos, condições gerais, **8 fotos obrigatórias** na ordem ao redor do carro
    (câmera traseira ou galeria), fotos de detalhe de avarias com legenda, checklist de 10 itens
    (OK/avaria com descrição), 10 acessórios e observações. Pendências mostradas antes de concluir;
    aviso ao sair com alterações não salvas.
  - Fotos comprimidas no aparelho, enviadas direto ao bucket privado `inspections` e registradas
    com SHA-256; cada foto é gravada assim que enviada (não se perde se a conexão cair depois).
  - **Concluída = imutável** (dados e fotos). Correção: cancelar com motivo (rascunho: equipe;
    concluída: admin/gerente) e fazer outra. Conclusão e cancelamento entram no histórico da locação.
  - **Relatório em PDF** gerado sob demanda: identificação, registro, checklist, acessórios,
    comparação com a entrega (na devolução), fotos e lista de integridade (SHA-256), linhas de
    assinatura. Visualização e download auditados.
  - **Comparação entrega × devolução**: km rodados, combustível, condições, avarias novas,
    acessórios não devolvidos e fotos lado a lado por posição.
  - Diálogos de **ativar** e **encerrar** a locação mostram a situação da vistoria e já sugerem a
    km registrada nela (a vistoria orienta, não bloqueia).
- **Relatórios**: novo relatório "Vistorias" (período, veículo, motorista, locação e situação,
  inclusive "concluídas com avarias"), com Excel e PDF.
- **PWA / offline**: service worker (`public/sw.js`) que guarda apenas arquivos públicos e
  imutáveis (`/_next/static`, ícones, logos) e a página `/offline`. Telas autenticadas, dados,
  PDFs, documentos e fotos **nunca** ficam no aparelho; nenhuma ação é enfileirada para reenvio
  (evita pagamentos duplicados). Aviso "Sem conexão" no topo quando o aparelho perde a rede.
- **Ações rápidas** no painel: Nova locação, Novo motorista, Novo veículo, **Registrar pagamento**
  (admin/gerente) e **Registrar manutenção**.
- **Dados de demonstração** opcionais: `pnpm db:demo` (só banco local; recusa outras URLs) cria,
  pelas mesmas regras do sistema, 5 locações (3 ativas com atrasos e pagamento parcial, 1 encerrada
  com km excedente e caução devolvida com desconto, 1 aguardando assinatura), parcelas, pagamentos,
  cauções, manutenções, despesas e contratos reais em PDF, além de 3 motoristas e 2 veículos.
  Somados ao seed: 8 motoristas, 7 veículos e 18 categorias de manutenção. Tudo marcado "(DEMO)".
- Correção de risco herdado (Fase 2): a limpeza de arquivos órfãos não remove mais um arquivo que
  já esteja registrado em outro cadastro.

### Migrations
- `20261226000100_vistorias_enums.sql`: evento de locação `vistoria`.
- `20261226000200_vistorias.sql`: `inspections` e `inspection_photos` (RLS: leitura e fotos
  pela equipe ativa; vistoria só pelas RPCs), listas fechadas de checklist/acessórios/fotos,
  trigger que congela fotos fora do rascunho, auditoria e RPCs `inspection_create`,
  `inspection_save`, `inspection_finish` e `inspection_cancel`.

### Testes
- Unitários: 114 (11 novos) — listas da vistoria iguais às do banco, comparação, datas no fuso de
  Brasília, formulário.
- Banco (pgTAP): 270 (32 novos em `07_vistorias.test.sql`): segurança, criação por situação da
  locação, validações, fotos obrigatórias, avaria exige foto, imutabilidade, km da devolução,
  cancelamento por papel e nova vistoria após cancelar.
- E2E: 55 aprovados + 3 pulados de propósito — vistoria completa no celular e no desktop (8 fotos reais, entrega, ativação com a km
  da vistoria, devolução com avaria, comparação, PDF, histórico) e cancelamento pelo gerente.
- Conferência visual a 360 px e desktop: sem erros no console e sem rolagem horizontal.

### Problemas identificados e corrigidos
- Zod 4 exige todas as chaves em `z.record(z.enum(...))`: salvar um rascunho com checklist
  incompleto falharia. Trocado por `z.partialRecord` (o banco continua exigindo tudo ao concluir).
- Listas com texto truncado alargavam a grade a 360 px: colunas com `minmax(0, 1fr)`.
- A seta "→" não existe na fonte padrão do PDF: trocada por "entrega / devolução".
- `process.exit` com conexões abertas abortava o Node no Windows (script de demonstração).

### Pendências (do usuário)
- ~~Aplicar `20261226000100` e `20261226000200` no Supabase em nuvem~~ — aplicadas em 21/12/2026
  (simulação antes; acesso sem login às tabelas e funções de vistoria conferido como negado).
- Desativar o cadastro público no painel do Supabase, trocar a senha do banco e trocar a senha
  provisória do administrador no primeiro acesso.
- Credenciais do WhatsApp Cloud API (ver docs/implantacao.md) e revisão jurídica da minuta e do
  termo da vistoria.

---

## Implantação no Cloudflare Workers (21/12/2026)

- Publicado em **https://vetta-locacoes.yuri-yca.workers.dev** com o adaptador OpenNext
  (`@opennextjs/cloudflare` 1.21, `wrangler` 4.176), banco no Supabase em nuvem (us-east-1).
- `pnpm deploy:cloudflare` (`scripts/deploy-cloudflare.mjs`): cópia limpa sem `.env`, build e
  publicação em contêiner Linux, chave de serviço como segredo do Worker. Detalhes em
  [implantacao.md](implantacao.md).
- Ajustes de código para o Worker: pdfkit dentro do bundle com fontes registradas
  (`src/lib/pdfkit.ts`), logo dos PDFs embutido (`src/lib/pdf-logo.ts`, gerado por
  `pnpm marca:gerar`), patch no `unicode-properties` (lia um arquivo do disco ao carregar),
  `serverExternalPackages` removido.
- Testado no endereço publicado: login, 20 telas (390 px), exportação PDF/Excel de relatórios,
  prévia do contrato com logo, Server Action (perfil), operador bloqueado no financeiro, service
  worker, nenhum erro no console. Usuários de teste temporários criados e apagados.
- Pendente (usuário): Supabase > Authentication > URL Configuration com a URL do Worker; plano
  Workers Paid para uso contínuo (CPU medida acima do limite do plano gratuito).

---

## Ajustes solicitados em 21/12/2026

1. **Foto do motorista** — causa: o enviador de documentos aceitava PDF no tipo "Foto de perfil"
   (o primeiro da lista), e o cabeçalho só mostra imagens. Agora há um botão de câmera no próprio
   avatar (`DriverProfilePhoto`), o tipo "Foto de perfil" só aceita imagem (tela, Server Action e
   constraint no banco) e PDFs já gravados como foto foram reclassificados como "Outro"
   (`20261227000500`).
2. **Locador PF ou PJ** — "Tipo de locador" em Configurações > Empresa; para PF: nome completo,
   CPF, RG, nacionalidade, estado civil e profissão. Recibos, PDFs de vistoria e contrato usam
   `locador.documento` (CPF ou CNPJ). O contrato usa o novo campo `{{locador.qualificacao}}`; a
   migração cria um **rascunho** do modelo com esse campo, que o administrador deve revisar e
   publicar (a geração para locador PF é bloqueada com aviso enquanto o modelo atual citar o CNPJ).
3. **Parcelas editáveis** — "Editar parcela" (vencimento, aluguel, taxas, desconto, descrição) e
   "Excluir", com motivo obrigatório, por RPC (`receivable_update`, `receivable_delete`). Eventos
   `parcela_editada`/`parcela_excluida` no histórico da locação; auditoria completa.
4. **Outras despesas do veículo** — despesas pontuais (agora também com data futura) e
   **recorrentes** semanais ou mensais (seguro, rastreador…), em Financeiro > Despesas >
   Recorrentes e na aba Manutenção do veículo. Os lançamentos são gerados 12 meses à frente e
   renovados todo dia pelo pg_cron; editar ou encerrar uma recorrência ajusta os lançamentos
   futuros ainda não pagos.
5. **Manutenção futura e previsão** — "Prever manutenção" (data, custo estimado, km) em
   Manutenção e na aba do veículo; alertas preventivos mostram "Agendada para…". "Registrar
   realização" abre o formulário já preenchido e vincula o registro (a previsão sai da projeção).
   Nova tela **Financeiro > Previsão**: receita contratada, custos (manutenções realizadas e
   previstas, despesas inclusive recorrentes) e lucro previsto mês a mês, por frota ou veículo
   (`finance_forecast`).

Migrações: `20261227000100` a `20261227000500` — aplicadas no Supabase em nuvem e publicadas no Cloudflare em 21/12/2026 (simulação antes; acesso sem login às tabelas e funções novas conferido como negado).

### Verificação
- Banco (pgTAP): 328 (58 novos em `08_ajustes.test.sql`).
- Unitários: 116. E2E: `ajustes.spec.ts` (foto, locador PF, edição/exclusão de parcela, despesa
  recorrente do veículo, manutenção prevista → previsão → realização), celular e desktop.


## Ajustes solicitados em 21/12/2026 (2ª rodada)

1. **E-mail de acesso com a marca do locador** — os modelos de convite e de redefinição de senha
   (`supabase/templates/`) agora mostram a logomarca cadastrada em Configurações > Empresa
   (imagem servida por `/marca/logo`, rota pública; sem logotipo, vale o da Vetta) e o nome do
   locador (`{{ .Data.company_name }}`, gravado em cada conta na criação e reaplicado quando o
   nome da empresa muda). Fundo claro para qualquer logotipo ficar legível; assuntos neutros.
   Logotipo em SVG é convertido para PNG no envio (leitores de e-mail não exibem SVG).
   **Na nuvem, os modelos precisam ser colados no painel do Supabase** (Authentication > Emails)
   e, por ser projeto gratuito criado depois de 03/06/2026, isso exige **SMTP próprio** — o
   serviço de e-mail padrão do Supabase não permite editar os modelos nesses projetos (e só
   entrega para membros da equipe do projeto).
2. **Pagamento após o uso** — cada parcela vence no dia seguinte ao fim do seu período: locação
   semanal ativada hoje tem a 1ª parcela daqui a 7 dias; mensal, daqui a 1 mês. O "Primeiro
   vencimento" do cadastro vem com esse padrão e aceita datas entre o dia seguinte ao início e o
   fim do 1º período (antes disso, os dias até ele viram um proporcional que vence nessa data).
   No encerramento antecipado, a parcela cortada vence no dia seguinte à devolução. Parcelas já
   geradas no modelo antigo não foram alteradas (podem ter sido negociadas; ajuste pela tela da
   parcela). Rascunhos do modelo de contrato ganharam a cláusula de pagamento após o uso.
3. **Contas a receber em ordem de vencimento** — Financeiro > A receber sempre do vencimento mais
   antigo para o mais novo, em todos os filtros.
4. **Previsto × realizado no veículo** — aba Financeiro do veículo: dois gráficos (com visão
   tabela), semana a semana (13 semanas) ou mês a mês (12 meses), em torno do período atual:
   **Previsto** (receita das parcelas × manutenções feitas e previstas + despesas) e **Realizado**
   (recebido × pago), com o resultado de cada período (`finance_periods`).

Migração: `20261228000100_pagamento_apos_uso.sql` — aplicada no Supabase em nuvem e publicada no Cloudflare em 21/12/2026.

### Verificação
- Banco (pgTAP): 350 (novo `09_pagamento_apos_uso.test.sql`; testes antigos ajustados ao novo
  primeiro vencimento).
- Unitários: 116. E2E: 70 passaram, 4 pulados de propósito; novo `ajustes-2.spec.ts` (convite no
  Mailpit com logomarca e nome, primeiro vencimento padrão, ordem do a receber, fluxo do veículo).

## Ajustes solicitados em 22/12/2026 — modelos de contrato

Ao emitir o contrato da locação, a equipe escolhe o modelo: **Contrato de locação** (locação
simples) ou **Contrato de locação + compra** (ao fim do prazo, ex. 48 meses, o veículo passa a
ser do motorista). O termo de vistoria **não** acompanha o PDF do contrato (é emitido na entrega).

- `contract_kind` (`locacao` | `locacao_compra`) no modelo e na locação; um modelo vigente e um
  rascunho por tipo; publicar troca só o vigente do mesmo tipo; a geração recusa modelo de outro
  tipo; com contrato assinado, o tipo da locação não muda.
- Os dois modelos usam o texto fornecido pelo locador, diagramado em seções (`layout = 'secoes'`:
  numeração do próprio texto, subitens recuados, preâmbulo sem título) e com a **Ficha de
  Descrição dos Veículos Locados** em anexo (veículo, placa, RENAVAM/chassi, vigência, valor do
  aluguel, forma de pagamento, valor total, franquia e km excedente na locação simples, caução).
  Assinaturas: locatário, locador e uma testemunha. O modelo antigo (v1) ficou no histórico.
- Datas, prazo, valores e nomes saem da locação e do cadastro: campos novos `{{locador.cpf_cnpj}}`,
  `{{locador.representante}}`, `{{locacao.duracao}}` (meses, semanas ou dias),
  `{{locacao.valor_total}}` (soma das parcelas geradas ou, antes da ativação, do cronograma
  previsto pelo banco), `{{locacao.periodicidade_plural}}`, `{{locacao.periodicidade_adverbio}}`,
  `{{locacao.valor_caucao}}`. "[NOME DA EMPRESA]", "Winner Digital…", "Cachoeirinha/RS", "R$ 8400",
  "3 meses/48 meses" e as datas do texto original viraram campos.
- Configurações > Empresa: **representante legal** (nome e CPF) da pessoa jurídica — obrigatório
  para emitir contratos com locador PJ.
- Cadastro da locação (passo Condições): "Modelo de contrato"; o diálogo "Gerar contrato" permite
  trocar o modelo na hora. Configurações > Contratos lista os modelos por tipo.
- Mantidos como o locador escreveu (para revisão jurídica): multa de 10% ao dia por atraso (o
  sistema calcula multa/juros pelos percentuais da locação), 6.4 e 6.5 repetidas, 1.9.1 "pagas em
  dia pelo locador", 9.3 "responsabilidade do locador", tolerância de 2 h, adicional de 40% do
  combustível, 30 diárias de lucros cessantes, R$ 100/dia pela não transferência. Corrigidos só
  erros de digitação e concordância (ex.: IGP-M, "Condições gerais", "pelo locatário",
  "concordata" → "recuperação judicial", "Código de Trânsito Brasileiro").

Migração: `20261229000100_modelos_contrato.sql` — aplicada no Supabase em nuvem e publicada no Cloudflare em 22/12/2026 (versão d389a054).

### Verificação
- Banco (pgTAP): 374 (novo `10_modelos_contrato.test.sql`; a guarda de modelos passou a recusar
  cláusula sem a chave `text`, que antes passava quando o título tinha 2+ caracteres).
- Unitários: 122.
- E2E: 70 passaram, 4 pulados de propósito (`contratos.spec.ts`: escolha do modelo ao gerar, nova versão com locação + compra, modelos por tipo em Configurações > Contratos).

## Mensageria — 22/12/2026

Mensagens de WhatsApp para os motoristas pela WhatsApp Business Cloud API (Meta), com registro de
tudo o que é enviado e recebido.

- **Nova mensagem** (menu Mensagens): modelo aprovado + textos livres do modelo, destinatários
  (um motorista, vários escolhidos ou grupos: ativos, com locação ativa, com parcela vencida) e
  quando enviar: **agora** ou **programado** (data e hora, uma vez ou repetindo todo dia/semana/mês
  até uma data opcional). Operador envia só para um motorista; grupos e vários motoristas, admin e
  gerente. Prévia com os campos do motorista (nome, próxima parcela, total vencido, placa...),
  preenchidos pelo banco no momento de cada envio.
- **Programadas**: disparos com próximo/último envio e resultado (entregues, falhas); pausar,
  retomar e cancelar (cancela também as mensagens ainda programadas).
- **Histórico**: enviadas e recebidas, com busca por motorista e filtro por situação; reenviar
  falhas.
- **Modelos** (admin): cópia local dos modelos aprovados no WhatsApp Manager.
- **Motorista > aba Mensagens**: conversa, situação de cada mensagem (enviada, entregue, lida,
  falhou com o motivo), resposta em texto livre dentro da janela de 24 h, atalho para enviar modelo
  e "Aceita receber mensagens da empresa" (SAIR/PARAR na resposta também desliga).
- Webhook `/integracoes/whatsapp/webhook` (assinatura HMAC) atualiza status e grava respostas;
  pg_cron a cada minuto gera as mensagens programadas e chama `/integracoes/mensagens/processar`
  (segredo no Vault). Sem WhatsApp configurado, "Enviar agora" fica desativado e nada é enviado
  (os envios programados aguardam a configuração).

Migração: `20261230000100_mensageria.sql` (pg_net, pg_cron `vetta-mensagens`) — aplicada no Supabase em nuvem e publicada no Cloudflare em 22/12/2026 (versão 067eabd0). Em 22/12/2026, com o **número de teste da Meta** (o número comercial ainda não está no portfólio do app): segredos no Cloudflare (versão d15af6aa), processador registrado no Vault, app assinado na WABA de teste, webhook do app cadastrado (campo `messages`) e modelo `lembrete_pagamento_semanal` enviado para aprovação e cadastrado em Mensagens > Modelos. O número de teste só entrega para até 5 destinatários cadastrados no painel. Correção no mesmo dia (versão f8c4f7c8): um modelo cadastrado só no sistema (`lembrete_vencimento`) falhava com o erro 132001 da Meta. Agora, com `WHATSAPP_BUSINESS_ACCOUNT_ID`, salvar um modelo o envia para aprovação da Meta (ou confere o texto, se já existir), a lista de modelos mostra a situação na Meta e o disparo confere o modelo antes (envio imediato só com modelo aprovado). Pendente: trocar `WHATSAPP_PHONE_NUMBER_ID` e `WHATSAPP_BUSINESS_ACCOUNT_ID` pelos do número comercial, aprovar o modelo na WABA real e criar o disparo semanal (segunda, 9h, locação ativa).

### Configuração na Meta (pendente do usuário)
Passo a passo em docs/implantacao.md, seção "Mensageria". Não houve acesso ao painel da Meta pelo
assistente; os dados (Phone Number ID, WABA ID, token permanente, App Secret) vão em `.env.nuvem`.

### Verificação
- Banco (pgTAP): 421 (novo `11_mensageria.test.sql`, 47 testes).
- Unitários: 137 (novo `mensagens.test.ts`: payloads da Cloud API, assinatura e leitura do webhook,
  variáveis, validação de disparos).
- E2E: 76 passaram, 4 pulados de propósito; novo `mensagens.spec.ts` (modelo → disparo semanal → cancelamento; operador sem grupos/modelos;
  webhook com verificação, assinatura, idempotência, conversa e SAIR).

## Ajustes solicitados em 23/12/2026 — veículo e despesas

1. **Aba Manutenção do veículo sem seções vazias**: manutenções previstas, plano preventivo (itens
   "Sem registro" saem da lista), histórico e outras despesas só aparecem quando há registro. Sem
   despesas, os botões "Despesa recorrente" e "Despesa pontual" ficam junto aos de manutenção; sem
   nada registrado, uma única linha avisa.
2. **Despesas em ordem crescente de vencimento** (menor data primeiro) em Financeiro > Despesas, na
   despesa recorrente, na aba do veículo e na previsão. Despesa sem vencimento usa a data da despesa
   e, na lista paginada, vai para o fim.
3. **Primeiro lançamento da despesa recorrente pode ser alterado** (migração
   `20261231000100_recorrencia_primeiro_lancamento.sql`, aplicada no Supabase em nuvem em 23/12/2026; telas ainda não publicadas): os lançamentos a pagar fora das novas datas
   são cancelados com motivo e desvinculados da recorrência (nada é apagado), os que faltam são
   gerados e os pagos não mudam. Recusa a nova data quando um lançamento pago ficaria fora do novo
   calendário (cobrança em dobro) e mantém o limite de 90 dias no passado. A periodicidade continua fixa.

Verificação: pgTAP 437 (novo `12_recorrencia_inicio.test.sql`), unitários 142, E2E 76 passaram e 4 pulados
de propósito (`ajustes.spec.ts` agora cobre a edição da data pela tela).

## Simulações de locação — 23/12/2026

Menu **Gestão > Simulações** (administrador e gerente; RLS com `private.has_role('admin', 'gerente')`).
Estudo de compra de um carro para locar a motoristas de app, para comparar carros mais caros (aluguel
maior) com mais baratos (aluguel menor) e com uma aplicação financeira (CDB a 1% a.m.).

- **Cadastro** (`rental_simulations`, migração `20270101000100_simulacoes.sql`): modelo e ano, categoria
  no app (texto livre: Uber Black, Comfort…), valor FIPE, valor real de compra, IPVA e licenciamento,
  seguro, rastreador e bloqueador, troca de óleo, suspensão e pneus (anuais), outras despesas livres
  (por mês, por ano ou % do aluguel, ex.: fundo de reserva de 10%), aluguel semanal, dias parados por
  mês e a taxa mensal da aplicação de comparação (padrão 1%). Auditoria e `updated_at`.
- **Cálculo oficial no banco** (`private.rental_simulation_metrics`, visão `rental_simulation_results`
  com `security_invoker`): mês médio de 30,42 dias (365 ÷ 12); receita = aluguel semanal ÷ 7 × dias
  locados; despesas anuais por 1/12 ao mês; lucro mensal e anual em R$ e em % sobre o valor de compra;
  margem; **payback** = primeiro mês em que o lucro acumulado alcança o valor de compra; aplicação com
  juros compostos (1% a.m. = 12,68% a.a.) e a diferença para o carro; aluguel semanal que só cobre as
  despesas e o que empata com a aplicação; compra × FIPE. Não considera desvalorização do carro,
  financiamento nem impostos sobre a receita (aviso na tela).
- **Prévia ao vivo** no formulário (`rental_simulation_preview`, mesma função, sem gravar) e
  **gráfico de payback** (`rental_simulation_projection`): lucro acumulado do carro × rendimento
  acumulado da aplicação, com a linha do valor de compra.
- **Comparação**: lista ordenável (maior rentabilidade, menor payback, maior lucro, mais recentes),
  gráfico de rentabilidade mensal de cada simulação contra a aplicação e botão **Duplicar** para
  variar um carro (outro aluguel, outro preço) sem redigitar.
- **Busca na tabela FIPE**: marca → modelo → ano pela API pública `fipe.parallelum.com.br`
  (espelho da tabela FIPE), chamada pelo servidor. Reconhece a marca e o ano já digitados no modelo,
  preenche modelo, ano, valor, código FIPE e mês de referência. Sem chave: 500 consultas por dia por
  IP (cache de 6 h no servidor); `FIPE_API_TOKEN` opcional aumenta o limite. Só dados públicos de
  veículos são enviados. O valor também pode ser digitado.

Verificação: pgTAP 471 (novo `13_simulacoes.test.sql`, 34 testes, com o exemplo de referência
calculado à mão), unitários 157 (novo `simulacoes.test.ts`), E2E `simulacoes.spec.ts` (cadastro com
prévia, duplicar, comparar, editar, excluir, celular e computador) e permissões; suíte E2E completa: 80
passaram e 4 pulados de propósito. Busca FIPE conferida
com consulta real. Migração aplicada na nuvem em 23/12/2026.

## Edição de locação em andamento — 23/12/2026

Todos os campos do cadastro de locação podem ser editados também depois da ativação (situação
**ativa** ou **suspensa**), por administrador e gerente (botão **Editar** ao lado de **Encerrar**).
Antes da ativação a edição continua como era (equipe ativa; contrato assinado exige cancelar o
contrato antes). Encerradas e canceladas não mudam. O veículo continua mudando só por **Mais ações >
Trocar veículo**, que registra a km de devolução e de entrega.

- **Banco** (migrações `20270102000100_editar_locacao_enums.sql` e `20270102000200_editar_locacao.sql`):
  `rental_edit(id, dados, motivo)` e `rental_edit_preview(id, dados)` (mesmo cálculo, sem gravar).
  Motorista, início, término, periodicidade, aluguel, taxas, desconto, primeiro vencimento, caução,
  forma de pagamento, franquia de km, multa, juros, políticas, seguro, modelo de contrato, observações
  e locação simultânea (esta só pelo administrador). Motivo obrigatório; a alteração vira evento
  **Locação editada** no histórico, com o antes e o depois e o resumo das parcelas.
- **Parcelas**: as pagas (ou parcialmente pagas) não mudam e precisam caber no novo período; os dias
  que elas já cobrem não são cobrados de novo. As em aberto sem pagamento são refeitas com as novas
  condições, mantendo o ciclo de cobrança; as que ficariam iguais são mantidas (inclusive
  renegociações manuais de valor ou vencimento). Parcela refeita que tinha histórico de ajuste é
  cancelada (fica registrada); sem histórico, é removida. Troca de motorista só sem pagamentos.
  Novo início não pode ser depois de hoje.
- **Tela**: o mesmo formulário de cadastro, em 3 passos, com o veículo só para leitura, o quadro
  **O que muda** (alterações e efeito nas parcelas, calculado pelo banco enquanto se digita) e o
  campo **Motivo da alteração**. Contrato ainda não assinado é refeito com os novos dados; contrato
  assinado não muda (formalize com um aditivo).

Verificação: pgTAP 506 (novo `14_editar_locacao.test.sql`, 35 testes: cronograma, parcela paga
mantida, renegociação preservada, semanal → mensal, troca de motorista, recusas e permissões),
unitários 157, E2E `editar-locacao.spec.ts` (gerente edita valor, término, multa e juros pelo
celular e pelo computador; operador não edita); suíte E2E completa: 84 passaram e 4 pulados de
propósito. Migrações aplicadas na nuvem em 23/12/2026 (acesso anônimo recusado, conferido pela API).

## Rodatrampo: nova marca e tipos de veículo — 23/12/2026

O sistema passa a se chamar **Rodatrampo** (domínio `rodatrampo.com`), slogan **"Toda roda no
controle."**, e deixa de ser só para carros de passeio: a frota inclui motos e utilitários de entrega.
A **Vetta Locações** (CNPJ 41.221.432/0001-00) é a desenvolvedora e detém os direitos autorais.

- **Identidade visual** (`docs/marca/README.md`, `scripts/gerar-marca.mjs`): símbolo de roda em
  movimento, logotipo "rodatrampo" (Archivo ExtraBold, "roda" em amarelo sinal), paleta asfalto
  (`#0E1217`) e sinal (`#F5B82E`); tokens renomeados para `--rt-*` e classes `text-signal`,
  `bg-asphalt`… Ícones do PWA, favicon, logo dos PDFs e e-mails, manifesto, títulos e service worker
  (cache `rodatrampo-v1`) atualizados. Textos que citavam a Vetta como locadora passaram a falar
  da "empresa"/"locadora" (os dados do locador continuam em Configurações > Empresa).
- **Crédito da desenvolvedora**: "Rodatrampo é um sistema desenvolvido pela Vetta Locações (CNPJ
  41.221.432/0001-00), que detém todos os direitos autorais." no rodapé do menu lateral, no menu
  "Mais" do celular e nas telas de acesso.
- **Tipos de veículo** (migração `20270103000100_tipos_veiculo.sql`): tabela `vehicle_types`
  configurável em **Configurações > Tipos de veículo** (administrador e gerente; equipe consulta),
  com os tipos iniciais Veículo de passeio, Moto e Veículo utilitário e uma categoria base (carro,
  moto, utilitário, caminhão) que define o ícone e a tabela FIPE. Desativar mantém o histórico.
  Veículos e simulações têm tipo obrigatório (padrão: o primeiro tipo ativo; os existentes viraram
  "Veículo de passeio"). Cadastro do veículo com o tipo no primeiro passo e exemplos conforme o
  tipo; lista com filtro por tipo e ícone; detalhe com o tipo. Variável `{{veiculo.tipo}}` nos
  modelos de contrato.
- **Simulações por tipo**: tipo de veículo no formulário (a busca FIPE consulta a tabela de carros e
  utilitários, motos ou caminhões conforme o tipo), filtro por tipo e quadro **Comparação por tipo de
  veículo** com as médias calculadas no banco (visão `rental_simulation_type_summary`).
- **Entregas**: aplicativos iFood, Rappi, Lalamove, Loggi e Mercado Livre no cadastro do motorista;
  categoria de manutenção "Kit relação" (motos).

Pendências para o usuário: os modelos de contrato vigentes falam em "transporte remunerado de
passageiros" e proíbem "transporte de cargas" — para motos e utilitários de entrega é preciso uma
versão do modelo com essa finalidade (revisão jurídica). O domínio precisa ser ligado ao Worker
(`docs/implantacao.md`, "Domínio rodatrampo.com").

Verificação: pgTAP 532 (novo `15_tipos_veiculo.test.sql`, 26 testes), unitários 163 (novo
`marca.test.ts`), E2E `tipos-veiculo.spec.ts` (marca e crédito, tipo novo pelo gerente, moto pelo
operador com filtro, simulações por tipo e FIPE de motos, celular e computador).


## E-mail de redefinição de senha em produção — 23/12/2026

Problema relatado: o link do e-mail de "Esqueci minha senha" levava a
`http://localhost:3000/?error=access_denied&error_code=otp_expired…`. A causa está na configuração do
Auth do Supabase da nuvem: o **Site URL** continua `http://localhost:3000` e `https://rodatrampo.com`
não está nas **Redirect URLs**. Quando o `redirectTo` pedido pelo app não está na lista, o Supabase usa
o Site URL. O link também tinha expirado: vale 1 hora, só uma vez, e um pedido novo invalida os anteriores.

O que mudou no código:

- **Modelos de e-mail** `supabase/templates/recovery.html` e `invite.html` no visual do Rodatrampo:
  fundo asfalto, cartão escuro, logotipo (`public/brand/rodatrampo-logo-email.png`), slogan, botão
  âmbar, nome e logotipo da locadora, aviso de validade, link alternativo e crédito da Vetta.
  Assuntos: "Redefinição de senha · Rodatrampo" e "Seu acesso ao Rodatrampo".
- **Link expirado ou inválido**: quando o Supabase devolve `error_code` em `/` ou `/login`, o proxy
  leva para `/recuperar-senha?erro=link-expirado` (ou `link-invalido`), e a tela explica o ocorrido e
  permite pedir um link novo.
- **`scripts/configurar-auth-nuvem.mjs`**: ajusta só o necessário no Auth da nuvem pela Management API
  (Site URL, Redirect URLs sem apagar as existentes, assuntos e os dois modelos). Sem `--aplicar` ele
  apenas mostra a diferença. Requer `SUPABASE_ACCESS_TOKEN` no `.env.nuvem`.
- `docs/implantacao.md`, passos 4 e 5, reescritos.

Código publicado (commit 511aa0a). Pendência para o usuário: configurar o Auth da nuvem (painel ou script). No plano
Free, trocar os modelos exige SMTP próprio. Depois disso, pedir um link novo em
https://rodatrampo.com/recuperar-senha.

Verificação: E2E `auth.spec.ts` (inclui o teste novo de link expirado e os conferidos no HTML do e-mail)
e `ajustes-2.spec.ts` (convite) — 19 passaram, 1 pulado. Unitários 163, lint e typecheck sem erros.

## Simulações: comprar o veículo ou aplicar o dinheiro — 23/12/2026

Pedido: comparar o ganho de comprar o veículo para locar com o de aplicar o mesmo capital a juros
compostos, considerando que, depois do payback, o dono ainda tem o veículo, que vale menos que o
preço de compra por causa da desvalorização.

- **Migration `20270104000100_simulacoes_patrimonio.sql`**: campo `depreciation_annual_pct` (padrão 10%
  ao ano, de 0 a 50) em `rental_simulations`. O cálculo oficial `private.rental_simulation_metrics`
  ganhou: valor do veículo no payback, patrimônio da locação (lucro acumulado + veículo), patrimônio
  da aplicação (compra × (1 + taxa)^n), diferença, mês em que a locação fica à frente e mês em que a
  aplicação a ultrapassa (busca até 120 meses). `rental_simulation_projection` agora devolve também
  `vehicle_value`, `rental_wealth` e `benchmark_wealth`. As visões de resultados e o resumo por tipo
  foram recriados com `security_invoker`.
- **Premissas**: desvalorização composta ao ano sobre o valor real de compra; o lucro do aluguel é
  somado sem render juros; sem impostos nem custo de venda do veículo.
- **Telas**: campo "Desvalorização do veículo (% ao ano)" no formulário; resumo do patrimônio no payback
  na prévia; no detalhe, seção **Comprar o veículo ou aplicar o dinheiro?** com três indicadores,
  explicação em texto, tabela ano a ano (com payback e virada), gráfico do patrimônio com o valor do
  veículo e escolha do período (2 a 10 anos); na lista, coluna **Patrimônio no payback**.

Exemplo (R$ 68.000, R$ 500/semana, 1% a.m., 10% a.a.): no payback (mês 47), locação R$ 114.165,45
(R$ 68.000 de volta + veículo de R$ 45.008,24) × aplicação R$ 108.545,91. A aplicação passa no mês 82.

Verificação: pgTAP 550 (novo `16_simulacoes_patrimonio.test.sql`, 18 testes), unitários (narrativa,
meses da tabela, horizonte, campo novo), E2E `simulacoes.spec.ts` e `tipos-veiculo.spec.ts` no celular e
no computador.

## WhatsApp pela Vonage — 23/12/2026

Pedido: usar o WhatsApp Business configurado na Vonage. A Vonage entrou como segundo provedor,
ao lado da Cloud API da Meta, escolhido por `WHATSAPP_PROVIDER=vonage`:

- `src/lib/integrations/whatsapp/vonage.ts`: Messages API (`/v1/messages`). Texto livre, modelos
  (mensagem `custom`) e contratos (arquivo por link, ou modelo com cabeçalho de documento).
- `vonage-auth.ts`: JWT RS256 da aplicação (Web Crypto, funciona no Workers) ou Basic (API key + secret).
- `vonage-templates.ts`: API de modelos (`/v2/whatsapp-manager/wabas/{waba}/templates`, só com JWT).
  Mensagens > Modelos passa a enviar e conferir os modelos na WABA da Vonage.
- Webhook `/integracoes/whatsapp/vonage` (Inbound URL e Status URL): confere o JWT HS256 com a
  signature secret e o `payload_hash` do corpo. Status submitted/delivered/read/rejected/undeliverable
  viram enviada/entregue/lida/falhou; mídia recebida vira rótulo e não é baixada.
- Contratos: com a Vonage, o PDF vai por link assinado do armazenamento privado, válido por 30 minutos.
- Gravação dos eventos de webhook compartilhada entre os provedores (`webhook-store.ts`).

Pendências para o usuário: Application ID + chave privada (`private.key`) ou API secret, WABA ID e
signature secret. Depois: segredos no Worker, troca do provedor, URLs do webhook na aplicação Vonage
e modelos salvos de novo para aprovação na WABA da Vonage.

Verificação: unitários 181 (novo `vonage.test.ts`, 15 testes: JWT, envio, erros, modelos, webhook,
configuração), lint, typecheck, build; webhook testado em servidor local (sem assinatura 401,
assinado 204 e gravado no banco, repetição ignorada).

### Ajustes de 24/12/2026
- Número do motorista no envio: `src/lib/integrations/whatsapp/phone.ts` normaliza para DDI + DDD +
  número só com dígitos, nos dois provedores (Meta e Vonage). Número brasileiro sem DDI (fixo com 10
  dígitos, ou celular com 11 e 9 depois do DDD) recebe 55; com "+"/"00" ou 12 a 15 dígitos fica como está.
  O cadastro já grava no padrão internacional (+55…) e o banco só aceita esse formato, então isto é
  uma proteção extra.
- Vonage: número de WhatsApp vinculado a uma aplicação recusa API key + secret (401). A produção usa o
  JWT da aplicação (`VONAGE_PRIVATE_KEY`). Mensagem de erro e documentação explicam o caso;
  `private.key` e `*.key` estão no `.gitignore`.
- O primeiro envio pela Vonage foi aceito, mas voltou com o erro 1022 (modelo inexistente ou não
  aprovado na conta do WhatsApp da Vonage): é preciso aprovar `lembrete_pagamento_semanal` nessa conta.
- Payback do veículo (aba Financeiro do veículo, só admin/gerente): `public.vehicle_payback(veículo)`
  (migration `20270105000100_veiculo_payback.sql`, teste pgTAP 17) calcula, no banco, valor de
  aquisição − parcelas de aluguel recebidas (pagamentos não estornados, juros e multa inclusos; caução,
  km excedente e despesas ficam fora). Mostra o percentual recuperado, quanto falta e a previsão da
  data: primeiro as parcelas em aberto por vencimento (as atrasadas contam como hoje), depois o ritmo do
  aluguel atual (semanal × 365/7/12); sem locação ativa, a média recebida nos últimos 90 dias. Quando já
  alcançado, mostra a data em que os recebimentos empataram com a aquisição. Sem valor de aquisição,
  pede para preencher o cadastro. E2E em `tests/e2e/veiculo-payback.spec.ts`.

## Multi-locadora (SaaS) — 26/12/2026

Pedido: landing page, cadastro com 7 dias grátis, isolamento entre clientes, bloqueio após o teste
sem pagamento e painel administrativo da plataforma. Detalhes em
`docs/arquitetura.md` (seção Multi-locadora).

### Implementado
- Migration `20270106000100_multi_tenant.sql`: `tenants`, `platform_settings` (R$ 29,90 por veículo/mês,
  7 dias de teste, 5 de carência), `platform_admins`, `tenant_payments`; `tenant_id` + RLS RESTRICTIVE em 35
  tabelas e no Storage; dono `rt_definer` nas funções definer (84 movidas); numeração e índices
  únicos por locadora; padrões copiados para cada locadora nova; mensageria e despesas recorrentes
  por locadora; funções `tenant_signup`, `my_subscription`, `platform_*`.
- Dados atuais → locadora legada Vetta Locações (yuri.yca@gmail.com), isenta de cobrança.
- Landing comercial = site estático do usuário (`landing/`, landing.rodatrampo.com), com o botão de teste
  apontando para `/cadastro`; `/` leva o visitante para a landing e quem está logado para o painel.
- Mensalidade por veículo (decisão do usuário em 27/12): preço por veículo (padrão R$ 29,90, negociável por
  locadora) × veículos cadastrados, sem excluídos e vendidos, mínimo 1 (`private.tenant_monthly_price`).
- Páginas: `/cadastro`, `/termos` e `/privacidade` (minutas, revisão jurídica
  pendente), `/assinatura` (bloqueio e instruções de pagamento), aviso de teste/atraso no topo.
- Painel `/admin`: visão geral (por situação, MRR, em atraso, recebido 6 meses, previsão de receita
  com renovações e testes, testes terminando, mensalidades vencendo), locadoras com filtros e
  contagens, detalhe com registrar/estornar pagamento, ajustar (nome, preço, fim do teste, isenção) e
  suspender/reativar; configurações da plataforma.
- Scripts: `criar-admin-plataforma.mjs` (`pnpm admin:plataforma`), `criar-admin.mjs --locadora`.

### Decisões tomadas sem consulta
- Pagamento registrado manualmente pelo administrador (sem gateway ainda).
- Carência de 5 dias só para mensalidade vencida; o fim do teste bloqueia no mesmo instante.
- Cadastro sem confirmação de e-mail; um número de WhatsApp para todas as locadoras.

### Verificação
- pgTAP: 18 arquivos (novo `18_multi_tenant.test.sql`, 44 testes: cadastro, limites, isolamento de
  tabelas e Storage, numeração, bloqueio/pagamento/carência/suspensão, funções definer).
- E2E `tests/e2e/multi-tenant.spec.ts`: `/` → landing; cadastro → painel; isolamento; teste vencido →
  /assinatura; pagamento pela plataforma libera; locadora não abre /admin.
- Correção encontrada nos testes: excluir uma locadora falhava porque a auditoria tentava registrar as
  linhas apagadas em cascata com o tenant já excluído (`private.tenant_exists` na auditoria; pgTAP 18).
- Pré-existente, não corrigido: excluir uma conta do Auth que cadastrou registros falha
  (`stamp_and_guard_soft_delete` devolve `created_by` após o `on delete set null`). O sistema desativa
  usuários em vez de excluir, então não afeta o uso.

## Cobrança automática pelo Asaas — 27/12/2026

**Implementado**
- Cobrança avulsa por período no Asaas (Pix, boleto ou cartão à escolha do cliente na fatura), com
  valor e vencimento calculados no banco (`platform_billing_charge_prepare`: preço por veículo ×
  veículos; vence no último dia do teste ou no dia seguinte ao fim do período pago; uma fatura em
  aberto por locadora). Não usamos a assinatura do Asaas porque a documentação não prevê alterar o
  valor dela, e a mensalidade muda com a frota.
- `/assinatura`: o administrador da locadora ativa a cobrança automática (nome, CPF/CNPJ, e-mail,
  celular; pré-preenchidos com a ficha da empresa), vê a fatura em aberto e paga pelo link do Asaas.
  Teste encerrado, atraso ou bloqueio: fatura na hora. Sem Asaas configurado, nada muda.
- Agendador (`pg_cron` `rodatrampo-cobrancas`, a cada 4 h) → `/integracoes/asaas/cobrancas`, que gera
  as faturas `charge_days_before` dias antes do vencimento (padrão 7, em `/admin/configuracoes`).
- Webhook `/integracoes/asaas/webhook`: pagamento confirmado registra a mensalidade e libera o acesso;
  estorno desfaz; contestação só sinaliza. Idempotente pelo id do evento.
- Painel: faturas por locadora, “Gerar fatura agora”, “Cancelar fatura em aberto”; pagamento manual
  cancela no Asaas a fatura que ele cobre; situação da integração em `/admin/configuracoes`.
- Registro e estorno de pagamento passaram para funções internas compartilhadas
  (`private.platform_apply_payment` / `platform_undo_payment`), com a mesma regra de período.

**Arquivos**: migration `20270107000100_cobranca_asaas.sql`; `src/lib/integrations/asaas.ts`;
`src/modules/billing/*`; `src/app/integracoes/asaas/*`; `src/components/billing/auto-billing.tsx`;
`src/components/platform/charge-actions.tsx`; `scripts/configurar-cobranca.mjs`.

**Testes**: pgTAP 19 (34); unitários `asaas.test.ts` (20); E2E multi-tenant confere que, sem
configuração, não há pagamento online simulado. Corrigida uma instabilidade antiga do helper `login`
no E2E (o administrador da plataforma é levado de /dashboard a /admin).

**Pendências**: conta no Asaas (sandbox primeiro) e chave; segredos `ASAAS_API_KEY`,
`ASAAS_WEBHOOK_TOKEN`, `BILLING_CRON_SECRET` no Worker; `db push`; `scripts/configurar-cobranca.mjs
--webhook`. As notificações do Asaas (e-mail/SMS) podem ter custo. Cartão com débito recorrente
automático (tokenização) não está incluído: o cliente paga cada fatura pelo link.

## E-mails pelo Resend — 27/12/2026

**Implementado**
- Convite e redefinição de senha do Supabase Auth pelo SMTP do Resend, com os modelos do Rodatrampo
  (`scripts/configurar-auth-nuvem.mjs` configura o SMTP quando há `RESEND_API_KEY`).
- E-mails automáticos às locadoras: boas-vindas, teste terminando em 3 dias, último dia de teste,
  teste encerrado, pagamento recebido e acesso bloqueado. O banco decide o que enviar
  (`platform_email_pending`) e garante um envio por locadora + tipo + referência (`tenant_emails`,
  até 3 tentativas); a aplicação monta o HTML (visual escuro com logotipo e botão amarelo, versão em
  texto) e envia pela API do Resend com chave de idempotência.
- Boas-vindas e pagamento recebido saem na hora; o pg_cron `rodatrampo-emails` (de hora em hora)
  chama `/integracoes/emails/processar` para os demais. Lembretes só entre 8 h e 20 h.

**Arquivos**: migration `20270109000100_emails_automaticos.sql`; `src/lib/integrations/resend.ts`;
`src/modules/emails/*`; `src/app/integracoes/emails/processar/route.ts`; `scripts/configurar-emails.mjs`.

**Testes**: pgTAP 21 (20); unitários `emails.test.ts` (16).

**Pendências**: domínio `rodatrampo.com` verificado no Resend; `db push`; segredo `RESEND_API_KEY` no
Worker; `scripts/configurar-emails.mjs`; token pessoal do Supabase para `configurar-auth-nuvem.mjs --aplicar`.

## Pix copia e cola e cobrança de parcela vencida — 28/12/2026

**Implementado**
- Campo de modelo `pix.copia_cola`: BR Code estático da locadora (chave, nome, cidade, valor e
  referência `RT{locação}P{parcela}`) e botão "Copiar código Pix" (link para `/pix/{id}`, página
  pública com botão de copiar, válida por 30 dias). Campos novos: `parcela.numero`, `parcela.valor`,
  `parcela.vencimento`, `parcela.valor_atualizado`.
- Mensagens > Cobrança automática: modelo, horas depois da meia-noite do vencimento (0 a 720),
  liga/desliga e últimas cobranças. Uma mensagem por parcela ainda em aberto, com o valor atualizado
  (multa e juros do contrato, carência da empresa). Ao ligar, parcelas vencidas há até 7 dias.
- Modelos: alteração de modelo existente na Meta/Vonage com o botão do Pix; o formulário recusa texto
  que começa ou termina com variável (regra da Meta).
- Reenvio de mensagem com Pix monta a mensagem de novo (valor e código atuais); cobrança de parcela
  quitada não é reenviada.

**Arquivos**: migration `20270110000100_cobranca_parcela_vencida.sql`;
`src/lib/integrations/whatsapp/template-components.ts`; `src/app/(app)/mensagens/cobranca/page.tsx`;
`src/app/pix/[id]/page.tsx`; `src/modules/messages/automation.ts`, `automation-form.tsx`, `copy-pix-button.tsx`.

**Testes**: pgTAP 22 (41); unitários `cobranca-pix.test.ts` (9); E2E em `mensagens.spec.ts`.

## Recebimentos pelo Asaas da locadora — 28/12/2026

**Implementado**
- Configurações > Recebimentos pelo Asaas (administrador): conectar com a chave da API (ambiente pelo
  prefixo, conta e chave Pix conferidas, webhook cadastrado automaticamente), trocar a chave, desconectar,
  dados bancários da empresa e últimas cobranças.
- Lembrete e cobrança de parcela vencida com o campo Pix: cobrança Pix do Asaas por parcela, criada no
  envio com o valor da mensagem; uma pendente por parcela, reaproveitada nos envios seguintes.
- Baixa automática pelo webhook da locadora (`/integracoes/asaas/locadoras/{id}`), idempotente por evento;
  multa e juros separados pelo valor pago; pagamento de parcela já quitada fica anotado, sem segundo lançamento.
- Cancelamento no Asaas das cobranças de parcelas quitadas por outro meio, canceladas ou com saldo alterado.
- Reserva: Pix estático da empresa se o Asaas falhar.
- Botão "Gerar Pix do Asaas" na parcela (Financeiro > Parcela): cria/atualiza a cobrança com o valor
  calculado no banco (`receivable_asaas_quote`, migration `20270112000100_asaas_pix_parcela.sql`) e mostra o
  copia e cola com botão de copiar e o link da cobrança no Asaas.

**Arquivos**: migration `20270111000100_asaas_locadoras.sql`; `src/modules/asaas/*`;
`src/app/(app)/configuracoes/asaas/page.tsx`; `src/app/integracoes/asaas/locadoras/[tenant]/route.ts`;
`src/lib/integrations/asaas.ts`; `src/modules/messages/dispatcher.ts`.

**Testes**: pgTAP 23 (52); unitários `asaas-locadoras.test.ts` (23); E2E em `configuracoes.spec.ts`.

## Anúncio do veículo e Instagram @rodatrampo — 01/01/2027

Pedido: no cadastro do veículo, colocar o veículo para locação com valor semanal, caução, em quantas
parcelas o caução pode ser dividido e quem paga manutenção e seguro (motorista, locador ou divididos);
gerar a imagem de divulgação (modelo de referência enviado, com o ano do veículo) e postar no Instagram
@rodatrampo. Decisões do usuário: **modelo fixo sem IA**, **aprovação no painel /admin** antes de publicar
e **imagem no feed** (o Reels só aceita vídeo).

**Implementado**
- Aba **Anúncio** no veículo (não aparece para vendido): valor semanal, caução (vazio = sem caução),
  caução dividido em até 1–24 parcelas, manutenção e seguro pagos pelo locador, motorista ou divididos
  (separados), observações para a legenda e "veículo anunciado" (pausa sem apagar). Administrador e
  gerente editam; operador vê e baixa a arte.
- Arte 1080 × 1350 (4:5, feed) desenhada no navegador com a foto real do veículo (escolha entre as fotos
  cadastradas, zoom e enquadramento), logotipo ou nome da locadora, marca + modelo, selo com o ano
  (fabricação/modelo), subtítulo por tipo de veículo, quadro com caução (e parcelamento), semana e
  manutenção/seguro, e botão "Fale com a {locadora}". Prévia ao vivo enquanto digita; botão **Baixar
  imagem** (JPEG).
- **Publicar no @rodatrampo**: envia a arte ao Storage e cria o pedido com a legenda montada pelo
  servidor (valores, ano, manutenção/seguro, observações, WhatsApp da locadora e hashtags) e uma
  fotografia dos valores. Só veículo disponível, com anúncio salvo e ativo; um pedido em análise por
  veículo; a locadora pode cancelar enquanto pendente e vê o status, o motivo da recusa e o link da
  publicação.
- Painel da plataforma **/admin/anuncios** (selo com a quantidade no menu): filas "Para aprovar",
  "Publicados" e "Recusados e cancelados"; legenda editável; **Aprovar e publicar** (Graph API:
  contêiner → aguarda → publica → link) ou **Recusar** com motivo. Veículo que deixou de estar disponível
  não é publicado. Falha fica registrada e pode ser aprovada de novo.
- Parcela do caução calculada no banco (coluna gerada `deposit_installment_amount`).

**Arquivos**: migration `20270113000100_anuncios_veiculos.sql`; `src/modules/listings/*` (format, ad-render,
form-values, queries, actions, listing-panel, listing-posts, listing-tab); `src/schemas/listings.ts`;
`src/lib/integrations/instagram.ts`; `src/modules/platform/listings.ts`; `src/app/admin/anuncios/page.tsx`;
`src/components/platform/listing-review-card.tsx`; aba em `src/app/(app)/veiculos/[id]/page.tsx`.

**Testes**: pgTAP 24 (35); unitários `anuncios.test.ts` (18); E2E `anuncios.spec.ts`.

**Pendências**: configurar a conta do Instagram (docs/implantacao.md, "Instagram @rodatrampo") e subir
`INSTAGRAM_ACCESS_TOKEN`/`INSTAGRAM_USER_ID` ao Worker.

## Cadastro do motorista interessado — 01/01/2027

Pedido: o anúncio pago no Instagram terá o botão "Cadastre-se aqui", que abre um formulário com os mesmos
campos do modelo enviado (Conexxa Locações), hospedado em cadastromotorista.rodatrampo.com. O motorista
recebe e-mail de que o cadastro está em análise pela locadora do anúncio; o administrador da locadora
recebe e-mail, vê todos os dados no Rodatrampo e aprova ou reprova (com motivo, normalmente documentos);
o motorista recebe o resultado por e-mail e a conversa segue por e-mail ou WhatsApp. Decisão do usuário:
**só aprova; cadastro depois** (aprovado, a locadora cadastra como motorista com os dados preenchidos).

**Implementado**
- Link de cadastro por anúncio (`cadastromotorista.rodatrampo.com/{código}`), mostrado na aba Anúncio do
  veículo e no cartão do /admin/anuncios, com botões de copiar e abrir. Anúncio pausado não aceita cadastros.
- Formulário público em 5 etapas, pensado para o celular: dados pessoais (nome, RG, CPF, WhatsApp, e-mail,
  Instagram), endereço de moradia e de pernoite do carro ("mesmo endereço") com comprovante, rotina
  (km por dia, horário, aplicativos, tempo de aplicativo, Black, particular, garagem, modelo de interesse já
  preenchido com o veículo, caução e aluguel, outra atividade, experiência com elétrico), duas referências
  e documentos (CNH obrigatória, até 6 prints do app, selfie com documento) com autorização LGPD em nome da
  locadora. Fotos comprimidas no navegador; arquivos até 10 MB; origem do anúncio (utm_*, fbclid) guardada.
- E-mails: confirmação ao motorista ("em análise pela {locadora}", resposta vai para o e-mail da locadora),
  aviso aos administradores com o link da análise (só o nome do motorista) e resultado da análise
  (aprovado, ou reprovado com o motivo). Aviso também no sino do sistema.
- **Motoristas › Interessados** (só administrador; botão com a quantidade em análise na lista de
  motoristas): lista por situação e página com todos os dados, documentos (links de 10 min), WhatsApp e
  e-mail do motorista e das referências, **Aprovar** (recado opcional) ou **Reprovar** (motivo obrigatório),
  possibilidade de mudar a decisão e **Reenviar e-mail**. Aprovado: **Cadastrar como motorista** abre o
  cadastro preenchido (nome, CPF, RG, e-mail, celular, aplicativos, tempo de app e observações com
  endereços e referências); a locadora completa nascimento e CNH e o motorista fica ligado ao interessado.

**Arquivos**: migration `20270114000100_motoristas_interessados.sql`; `src/modules/driver-leads/*`;
`src/schemas/driver-leads.ts`; `src/app/cadastro-motorista/[code]/page.tsx`;
`src/app/(app)/motoristas/interessados/*`; `src/proxy.ts` (subdomínio); `renderLayout` com botão e rodapé
opcionais.

**Testes**: pgTAP 25 (31); unitários `interessados.test.ts` (17); E2E `interessados.spec.ts`.

**Pendências**: aplicar a migration na nuvem; adicionar o domínio personalizado
`cadastromotorista.rodatrampo.com` ao Worker (docs/implantacao.md, "Cadastro do motorista interessado").
Arquivos de cadastros não concluídos (apagados após 2 dias) ficam no bucket até uma limpeza manual.
