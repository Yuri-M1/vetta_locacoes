# Entrega automática do Manual do Pequeno Locador

O fluxo usa o cadastro existente. O teste nasce ativo quando a conta da locadora e o proprietário no Auth são criados. A fila registra apenas novos cadastros (não há disparo retroativo). O Worker tenta entregar o PDF no próprio cadastro e o agendador tenta novamente a cada 2 minutos quando houver falha transitória. Erro de e-mail não cancela a conta. A entrega do PDF tem sua própria fila e mensagem, e não substitui os demais e-mails automáticos de boas-vindas, assinatura e cobrança da plataforma. A confirmação do Resend significa aceitação pelo provedor, não garantia de leitura ou chegada à caixa de entrada.

## Ativação em produção (antes de integrar a branch em main)

1. Resend: adicione o domínio de envio `email.rodatrampo.com` e verifique os registros SPF/DKIM/MX indicados pelo painel. Não altere MX/SPF do domínio raiz ou outros registros existentes sem necessidade. Habilite envio, não recebimento. Use a chave **Sending access** restrita ao domínio.
2. Supabase: aplique a migration `20270108000100_trial_manual.sql` depois das anteriores. O bucket `trial-materials` deve estar **privado**, sem políticas de acesso de clientes. No Storage, crie a pasta `v1` e carregue somente o PDF aprovado com nome exato `Manual_do_Pequeno_Locador_Roda_Trampo.pdf`. SHA-256 esperado: `7fd42622a5f1a162f8f28cf6d14f4c34a4367f371c9d35ee07cdc0465d19695d`. Não disponibilize o PDF em `public/`, GitHub, URL pública ou landing.
3. Cloudflare > Workers & Pages > **vetta-locacoes** (Worker, não projeto Pages nem Worker da landing) > Settings > Variables and Secrets: cadastre `RESEND_API_KEY` como **Secret** e `TRIAL_MANUAL_FROM` como variável com `Roda Trampo <boasvindas@email.rodatrampo.com>`. O Reply-To é `vettaglobal@gmail.com`. Não envie a chave pelo chat, GitHub ou variável pública; use diretamente o painel seguro. Deploy automático deve manter variáveis existentes (`--keep-vars`).
4. Verifique que o agendador de cobrança existente tem URL e segredo no Supabase Vault (apenas presença, nunca imprimir valores):
   ```sql
   select name from vault.secrets
   where name in ('rodatrampo_billing_url','rodatrampo_billing_secret');
   select jobname, schedule, active from cron.job where jobname = 'rodatrampo-manual-teste';
   ```
   Se ausente, configure o dispatcher existente conforme `scripts/configurar-cobranca.mjs`, sem a opção --webhook. O mesmo segredo da cobrança protege o novo endpoint. Se não houver pg_cron ou dispatcher, o envio imediato continua funcionando, mas as tentativas agendadas não.
5. Após confirmar credenciais e arquivo, integre a branch e confira os dois deploys (Worker do sistema e landing). Não antecipe a promessa de envio automático na landing sem ativar a integração.
6. Teste com **um endereço de e-mail real controlado pelo proprietário**, usando um cadastro de teste explícito. Confirme o recebimento do PDF, o registro `sent` e o mesmo hash do anexo, e verifique que login ou recarregamento não disparam outra entrega. Não use endereços de pessoas reais sem autorização e limpe o cadastro de teste conforme política existente.

## Monitoramento

```sql
select state, count(*) from private.trial_manual_deliveries group by state;
select tenant_id, state, attempts, last_error, created_at, sent_at
from private.trial_manual_deliveries where state <> 'sent'
order by created_at desc limit 50;
```

O provedor tem uma chave de idempotência por locadora/edição; não trocar o remetente ou o arquivo durante a janela de retry. O objeto da edição v1 é imutável; uma nova edição deve ter outro caminho e hash. A fila usa um token de claim, até oito tentativas e janela de retry inferior à vigência de 24h da chave do Resend. Falhas permanentes e expiração exigem análise no painel; não reenvie cegamente um resultado incerto. Nenhum envio histórico é executado automaticamente.

## Verificação do desenvolvimento

`pnpm db:types` após aplicar a migration no banco local. Execute `pnpm lint && pnpm typecheck && pnpm test && pnpm test:db && pnpm build && pnpm test:e2e`. Os testes unitários usam HTTP simulado, sem enviar e-mails, e o pgTAP verifica o acesso à fila, a ativação, a idempotência e o retry. Em desenvolvimento/testes, não configure chave de produção. O código da página de cadastro só exibe o benefício automático se as configurações de envio estiverem presentes.
