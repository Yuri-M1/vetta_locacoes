-- Recebimentos pelo Asaas da locadora: conexão (Vault), Pix por parcela nas mensagens,
-- baixa automática pelo webhook, cancelamento de cobranças e isolamento entre locadoras.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(52);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000023a1', 'admin23@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Asaas"}'),
  ('00000000-0000-0000-0000-0000000023a2', 'gerente23@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Asaas"}'),
  ('00000000-0000-0000-0000-0000000023a3', 'operador23@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Asaas"}');

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'email', 'x@teste.local')::text, true);
end $$;
create or replace function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;

update public.company_settings
   set pix_key_type = 'cnpj', pix_key = '41221432000100', bank_holder_name = 'Vetta Locações', address_city = 'Brasília', grace_days = 0
 where id = 1;
insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, whatsapp, cnh_number, cnh_category, cnh_expiry_date, status) values
  ('00000000-0000-0000-0000-0000000023d1', 'Rita Asaas Teste', '24681357928', '1990-01-01', '+5561900000231', '+5561990000232', '90000000231', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-0000000023e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'ASA2A23', '90817263549', 'flex', 10000);

-- Semanal de 4 parcelas de 1.000 (vencimentos hoje-14, hoje-7, hoje, hoje+7), multa 10% e juros 1% a.m.
select pg_temp.login('00000000-0000-0000-0000-0000000023a1');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period,
                            rent_amount, late_fine_percent, late_interest_percent)
values ('00000000-0000-0000-0000-0000000023f1', '00000000-0000-0000-0000-0000000023d1', '00000000-0000-0000-0000-0000000023e1',
        private.today_br() - 21, private.today_br() + 6, private.today_br() - 14, 'semanal', 1000, 10, 1);
select is(public.rental_activate('00000000-0000-0000-0000-0000000023f1', 10000), 4, 'locação ativada com 4 parcelas');
insert into public.message_templates (id, label, meta_name, body, variables) values
  ('00000000-0000-0000-0000-0000000023c1', 'Cobrança Pix', 'cobranca_pix_23',
   'Olá, {{1}}! Parcela {{2}}: {{3}}. Pix: {{4}}. Obrigado.',
   '["motorista.primeiro_nome","parcela.numero","parcela.valor_atualizado","pix.copia_cola"]');
select pg_temp.logout();

create or replace function pg_temp.rec(n int) returns uuid language sql as $$
  select id from public.receivables where rental_id = '00000000-0000-0000-0000-0000000023f1' and kind = 'aluguel' and installment_number = n
$$;
create temp table ids as select pg_temp.rec(1) r1, pg_temp.rec(2) r2, pg_temp.rec(3) r3, pg_temp.rec(4) r4;
grant select on ids to authenticated, service_role, anon;

-- -----------------------------------------------------------------------------
-- Estrutura e segurança
-- -----------------------------------------------------------------------------
select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname in ('tenant_asaas_accounts', 'asaas_customers', 'receivable_charges')),
  'RLS ligado nas tabelas do Asaas');
select ok(not has_function_privilege('authenticated', 'public.asaas_tenant_credentials(uuid)', 'execute'), 'equipe não lê a chave (só o servidor)');
select ok(not has_function_privilege('authenticated', 'public.asaas_charge_webhook(uuid, text, text, jsonb)', 'execute'), 'equipe não chama o webhook');
select ok(not has_function_privilege('anon', 'public.asaas_account_connect(text, text, text, text, text, text, text, boolean)', 'execute'),
  'anônimo não conecta conta');

-- -----------------------------------------------------------------------------
-- Conexão
-- -----------------------------------------------------------------------------
create temp table hook as select encode(extensions.digest('token-de-teste-23', 'sha256'), 'hex') as h;
grant select on hook to authenticated, service_role;
select pg_temp.login('00000000-0000-0000-0000-0000000023a3');
select throws_ok($$select public.asaas_account_connect('$aact_hmlg_000000000000000000000000abcd', 'sandbox', 'X', '', '', 'wh1', (select h from hook), true)$$,
  '42501', null, 'operador não conecta o Asaas');
select pg_temp.login('00000000-0000-0000-0000-0000000023a2');
select throws_ok($$select public.asaas_account_connect('$aact_hmlg_000000000000000000000000abcd', 'sandbox', 'X', '', '', 'wh1', (select h from hook), true)$$,
  '42501', null, 'gerente não conecta o Asaas');
select throws_ok('select * from public.tenant_asaas_accounts', '42501', null, 'equipe não lê a tabela da conta');
select pg_temp.login('00000000-0000-0000-0000-0000000023a1');
select throws_ok($$select public.asaas_account_connect('chave-errada', 'sandbox', 'X', '', '', 'wh1', (select h from hook), true)$$,
  '22023', null, 'chave fora do formato é recusada');
select lives_ok($$select public.asaas_account_connect('$aact_hmlg_000000000000000000000000abcd', 'sandbox', 'Vetta Sandbox', '41.221.432/0001-00', 'wal_1', 'wh1', (select h from hook), true)$$,
  'administrador conecta o Asaas');
select is((select connected::text || '|' || environment || '|' || key_hint || '|' || account_document from public.asaas_account_status()),
  'true|sandbox|abcd|41221432000100', 'situação mostra só o final da chave');
select lives_ok($$select public.asaas_account_connect('$aact_hmlg_111111111111111111111111wxyz', 'sandbox', 'Vetta Sandbox', '', '', 'wh2', (select h from hook), true)$$,
  'trocar a chave');
select pg_temp.logout();
select is((select count(*)::int from vault.secrets where name = 'asaas_api_key_00000000-0000-4000-a000-000000000001'), 1, 'um segredo por locadora no Vault');
select pg_temp.as_service();
select is((select api_key || '|' || active::text || '|' || (webhook_token_hash = (select h from hook))::text
             from public.asaas_tenant_credentials('00000000-0000-4000-a000-000000000001')),
  '$aact_hmlg_111111111111111111111111wxyz|true|true', 'servidor lê a chave atual do Vault e o hash do webhook');
select pg_temp.logout();

-- -----------------------------------------------------------------------------
-- Mensagens: Pix marcado para o Asaas e troca pelo Pix da cobrança
-- -----------------------------------------------------------------------------
update public.company_settings set pix_key_type = null, pix_key = null where id = 1;
create temp table m1 as
  select private.message_enqueue('00000000-0000-0000-0000-0000000023c1', '00000000-0000-0000-0000-0000000023d1', '{}', (select r2 from ids), null, null, 'parcela_vencida') as id;
grant select on m1 to service_role, anon;
select is((select m.status::text || '|' || p.provider || '|' || (p.code is null)::text || '|' || p.amount::text || '|' || p.charge_due::text || '|' || (p.receivable_id = (select r2 from ids))::text
             from public.messages m join public.message_pix p on p.message_id = m.id where m.id = (select id from m1)),
  'pendente|asaas|true|1102.33|' || private.today_br()::text || '|true',
  'com o Asaas, a mensagem sai mesmo sem chave Pix própria; cobrança pelo valor atualizado, vencendo hoje');
select pg_temp.as_service();
select is(public.messaging_pix_fallback((select id from m1), 'teste'), false, 'sem Pix estático, o envio sabe que não há alternativa');
select pg_temp.logout();

insert into public.receivable_charges (id, tenant_id, receivable_id, driver_id, environment, external_id, value, due_date, pix_payload, invoice_url)
values ('00000000-0000-0000-0000-0000000023b1', '00000000-0000-4000-a000-000000000001', (select r2 from ids), '00000000-0000-0000-0000-0000000023d1',
        'sandbox', 'pay_23_2', 1102.33, private.today_br(), '00020101021226900014br.gov.bcb.pix2568qr.asaas.com/cobv/abc5204000053039865802BR6304ABCD',
        'https://sandbox.asaas.com/i/pay23');
select throws_ok($$insert into public.receivable_charges (tenant_id, receivable_id, environment, value, due_date)
                   values ('00000000-0000-4000-a000-000000000001', (select r2 from ids), 'sandbox', 10, private.today_br())$$,
  '23505', null, 'uma cobrança pendente por parcela');
select pg_temp.as_service();
select lives_ok($$select public.messaging_pix_resolve((select id from m1), '00000000-0000-0000-0000-0000000023b1')$$, 'servidor troca o Pix pelo da cobrança');
select pg_temp.logout();
select is((select (m.params ->> 3) || '|' || (m.body like '%qr.asaas.com/cobv/abc%')::text || '|' || p.code || '|' || (p.charge_id is not null)::text
             from public.messages m join public.message_pix p on p.message_id = m.id where m.id = (select id from m1)),
  '00020101021226900014br.gov.bcb.pix2568qr.asaas.com/cobv/abc5204000053039865802BR6304ABCD|true|00020101021226900014br.gov.bcb.pix2568qr.asaas.com/cobv/abc5204000053039865802BR6304ABCD|true',
  'texto, parâmetro do modelo e botão com o Pix do Asaas');
set local role anon;
select is((select invoice_url from public.pix_link((select id from m1))), 'https://sandbox.asaas.com/i/pay23', 'página pública mostra o link da cobrança');
reset role;

-- -----------------------------------------------------------------------------
-- Botão "Gerar Pix do Asaas" da parcela: valor e vencimento calculados no banco
-- -----------------------------------------------------------------------------
create temp table late1 as
  select round(1000 + (l ->> 'fine')::numeric + (l ->> 'interest')::numeric, 2) as amount
    from (select private.receivable_late_calc((select r1 from ids), private.today_br()) as l) x;
grant select on late1 to authenticated;
select ok(not has_function_privilege('anon', 'public.receivable_asaas_quote(uuid)', 'execute'), 'anônimo não calcula Pix de parcela');
select pg_temp.login('00000000-0000-0000-0000-0000000023a2');
select is((select amount::text || '|' || charge_due::text from public.receivable_asaas_quote((select r4 from ids))),
  '1000.00|' || (private.today_br() + 7)::text, 'parcela a vencer: saldo, no vencimento da parcela');
select is((select amount::text || '|' || charge_due::text from public.receivable_asaas_quote((select r1 from ids))),
  (select amount::text from late1) || '|' || private.today_br()::text, 'parcela vencida: valor atualizado para hoje, vencendo hoje');
select pg_temp.login('00000000-0000-0000-0000-0000000023a3');
select throws_ok($$select * from public.receivable_asaas_quote((select r4 from ids))$$, '42501', null, 'operador não gera Pix da parcela');
select pg_temp.logout();

-- -----------------------------------------------------------------------------
-- Webhook: baixa automática
-- -----------------------------------------------------------------------------
select pg_temp.as_service();
select is(public.asaas_charge_webhook('00000000-0000-4000-a000-000000000001', 'evt_1', 'PAYMENT_RECEIVED',
  jsonb_build_object('id', 'pay_23_2', 'value', 1102.33, 'paymentDate', private.today_br())), 'baixado', 'Pix recebido: baixa automática');
select pg_temp.logout();
select is((select r.status::text || '|' || p.amount::text || '|' || p.method::text || '|' || p.reference
             from public.receivables r join public.payments p on p.receivable_id = r.id where r.id = (select r2 from ids)),
  'pago|1102.33|pix|Asaas pay_23_2', 'parcela quitada com o recebimento do Asaas');
select is((select string_agg(kind::text || ':' || amount::text, ',' order by kind) from public.receivable_adjustments where receivable_id = (select r2 from ids)),
  'juros:2.33,multa:100.00', 'o que passou do saldo virou multa e juros pela regra do contrato');
select is((select status || '|' || (payment_id is not null)::text from public.receivable_charges where id = '00000000-0000-0000-0000-0000000023b1'),
  'paga|true', 'cobrança paga e ligada ao recebimento');
select pg_temp.as_service();
select is(public.asaas_charge_webhook('00000000-0000-4000-a000-000000000001', 'evt_1', 'PAYMENT_RECEIVED',
  jsonb_build_object('id', 'pay_23_2', 'value', 1102.33)), 'repetido', 'mesmo evento não baixa duas vezes');
select is(public.asaas_charge_webhook('00000000-0000-4000-a000-000000000001', 'evt_1b', 'PAYMENT_CONFIRMED',
  jsonb_build_object('id', 'pay_23_2', 'value', 1102.33)), 'repetido', 'outro evento da mesma cobrança paga também não');
select is(public.asaas_charge_webhook('00000000-0000-4000-a000-000000000001', 'evt_2', 'PAYMENT_RECEIVED',
  jsonb_build_object('id', 'pay_de_outro_sistema', 'value', 50)), 'ignorado', 'cobrança que não é do sistema é ignorada');
select pg_temp.logout();
select is((select count(*)::int from public.payments where receivable_id = (select r2 from ids)), 1, 'um único recebimento');

-- Pix pelo valor da parcela antes do vencimento (sem multa).
insert into public.receivable_charges (id, tenant_id, receivable_id, driver_id, environment, external_id, value, due_date)
values ('00000000-0000-0000-0000-0000000023b4', '00000000-0000-4000-a000-000000000001', (select r4 from ids), '00000000-0000-0000-0000-0000000023d1',
        'sandbox', 'pay_23_4', 1000, private.today_br() + 7);
select pg_temp.as_service();
select is(public.asaas_charge_webhook('00000000-0000-4000-a000-000000000001', 'evt_4', 'PAYMENT_RECEIVED',
  jsonb_build_object('id', 'pay_23_4', 'value', 1000, 'paymentDate', private.today_br())), 'baixado', 'parcela futura paga pelo Pix');
select pg_temp.logout();
select is((select status::text || '|' || (select count(*) from public.receivable_adjustments a where a.receivable_id = r.id)::text
             from public.receivables r where r.id = (select r4 from ids)), 'pago|0', 'sem multa nem juros');

-- Pago no Asaas com a parcela já quitada por outro meio.
insert into public.receivable_charges (id, tenant_id, receivable_id, driver_id, environment, external_id, value, due_date)
values ('00000000-0000-0000-0000-0000000023b3', '00000000-0000-4000-a000-000000000001', (select r3 from ids), '00000000-0000-0000-0000-0000000023d1',
        'sandbox', 'pay_23_3', 1000, private.today_br());
select pg_temp.login('00000000-0000-0000-0000-0000000023a3');
select throws_ok($$select set_config('rodatrampo.system_finance', 'on', true), public.receivable_pay((select r3 from ids), private.today_br(), 1000, 'pix')$$,
  '42501', null, 'usuário não usa a marca da baixa automática para registrar recebimento');
select pg_temp.login('00000000-0000-0000-0000-0000000023a1');
select lives_ok($$select public.receivable_pay((select r3 from ids), private.today_br(), 1000, 'dinheiro')$$, 'recebimento em dinheiro da parcela 3');
select pg_temp.logout();
select ok((select cancel_requested_at is not null from public.receivable_charges where id = '00000000-0000-0000-0000-0000000023b3'),
  'parcela recebida por outro meio: cobrança marcada para cancelar no Asaas');
select pg_temp.as_service();
select is(public.asaas_charge_webhook('00000000-0000-4000-a000-000000000001', 'evt_3', 'PAYMENT_RECEIVED',
  jsonb_build_object('id', 'pay_23_3', 'value', 1000)), 'sem_parcela', 'pagamento duplicado não vira segundo recebimento');
select pg_temp.logout();
select ok((select note like 'Pago no Asaas com a parcela já fora de aberto%' from public.receivable_charges where id = '00000000-0000-0000-0000-0000000023b3'),
  'aviso para conferir e devolver');

-- Cancelamento e estorno.
insert into public.receivable_charges (id, tenant_id, receivable_id, driver_id, environment, external_id, value, due_date)
values ('00000000-0000-0000-0000-0000000023b5', '00000000-0000-4000-a000-000000000001', (select r1 from ids), '00000000-0000-0000-0000-0000000023d1',
        'sandbox', 'pay_23_1', 1000, private.today_br());
select pg_temp.as_service();
select is(public.asaas_charge_webhook('00000000-0000-4000-a000-000000000001', 'evt_5', 'PAYMENT_DELETED', jsonb_build_object('id', 'pay_23_1')),
  'cancelada', 'cobrança excluída no Asaas');
select is(public.asaas_charge_webhook('00000000-0000-4000-a000-000000000001', 'evt_6', 'PAYMENT_REFUNDED', jsonb_build_object('id', 'pay_23_2')),
  'estornada', 'estorno no Asaas');
select pg_temp.logout();
select is((select string_agg(status, ',' order by id) from public.receivable_charges where id in ('00000000-0000-0000-0000-0000000023b5', '00000000-0000-0000-0000-0000000023b1')),
  'estornada,cancelada', 'situações atualizadas');

-- Agendador chama o processador quando há cobrança a cancelar (sem Vault configurado nos testes: só não falha).
select lives_ok('select private.messaging_tick()', 'agendador com cobranças a cancelar');
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select pg_temp.login('00000000-0000-0000-0000-0000000023a2');
select throws_ok($$select * from public.receivable_asaas_quote((select r2 from ids))$$, 'P0001', 'A parcela não está em aberto.', 'parcela quitada não gera Pix');
select pg_temp.logout();

-- -----------------------------------------------------------------------------
-- Isolamento entre locadoras
-- -----------------------------------------------------------------------------
select public.tenant_signup('Locadora Asaas B', 'dono23@teste.local', repeat('c', 64));
create temp table tb as select id from public.tenants where owner_email = 'dono23@teste.local';
grant select on tb to authenticated, service_role;
select set_config('app.tenant_id', '', false);
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000023b9', 'dono23@teste.local', json_build_object('role', 'admin', 'tenant_id', (select id from tb))::jsonb, '{"full_name":"Dono B"}');
select pg_temp.login('00000000-0000-0000-0000-0000000023b9');
select is((select count(*)::int from public.receivable_charges), 0, 'outra locadora não vê as cobranças');
select is((select count(*)::int from public.asaas_account_status()), 0, 'nem a conta do Asaas');
select pg_temp.as_service();
select is(public.asaas_charge_webhook((select id from tb), 'evt_b1', 'PAYMENT_RECEIVED', jsonb_build_object('id', 'pay_23_4', 'value', 1000)),
  'ignorado', 'webhook de outra locadora não alcança cobranças desta');
select pg_temp.logout();
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);

-- -----------------------------------------------------------------------------
-- Desconectar
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000023a1');
select lives_ok('select public.asaas_account_disconnect()', 'administrador desconecta');
select is((select connected::text || '|' || coalesce(key_hint, '-') from public.asaas_account_status()), 'false|-', 'desligado e sem a chave');
select pg_temp.logout();
select is((select count(*)::int from vault.secrets where name = 'asaas_api_key_00000000-0000-4000-a000-000000000001'), 0, 'chave apagada do Vault');
select pg_temp.login('00000000-0000-0000-0000-0000000023a1');
select throws_ok($$select * from public.receivable_asaas_quote((select r1 from ids))$$, 'P0001', 'Conecte o Asaas em Configurações > Recebimentos pelo Asaas.',
  'sem o Asaas conectado, o botão avisa');
select pg_temp.logout();
update public.company_settings set pix_key_type = 'cnpj', pix_key = '41221432000100' where tenant_id = '00000000-0000-4000-a000-000000000001';
create temp table m2 as
  select private.message_enqueue('00000000-0000-0000-0000-0000000023c1', '00000000-0000-0000-0000-0000000023d1', '{}', null, null, null, null) as id;
select is((select provider from public.message_pix where message_id = (select id from m2)), 'estatico', 'sem o Asaas, volta o Pix da chave da empresa');

select * from finish();
rollback;
