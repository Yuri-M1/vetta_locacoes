-- Cobrança automática pelo Asaas: geração da cobrança, webhook idempotente, estorno e permissões.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'email', 'x@teste.local')::text, true);
end $$;
create or replace function pg_temp.su() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

select set_config('app.tenant_id', '', false);
select public.tenant_signup('Locadora Cobrança', 'dono19@teste.local', repeat('9', 64));
create temp table b as select id from public.tenants where owner_email = 'dono19@teste.local';
grant select on b to authenticated;
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000019b1', 'dono19@teste.local', json_build_object('role', 'admin', 'tenant_id', (select id from b))::jsonb, '{"full_name":"Dono 19"}'),
  ('00000000-0000-0000-0000-0000000019b2', 'operador19@teste.local', json_build_object('role', 'operador', 'tenant_id', (select id from b))::jsonb, '{"full_name":"Operador 19"}');

-- Teste termina daqui a 3 dias; 2 veículos ativos.
update public.tenants set trial_ends_at = ((private.today_br() + 3)::timestamp + interval '23 hours 59 minutes') at time zone 'America/Sao_Paulo' where id = (select id from b);
select set_config('app.tenant_id', (select id from b)::text, false);
insert into public.vehicles (tenant_id, brand, model, manufacture_year, model_year, color, plate, fuel) values
  ((select id from b), 'Teste', 'Um', 2024, 2024, 'Prata', 'CBR1A11', 'flex'),
  ((select id from b), 'Teste', 'Dois', 2024, 2024, 'Prata', 'CBR1A12', 'flex');
select set_config('app.tenant_id', '', false);

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000019b1');
select throws_ok($$select public.platform_billing_webhook('evt_x', 'PAYMENT_RECEIVED', '{}'::jsonb)$$, '42501', null,
  'usuário não chama o webhook de cobrança');
select throws_ok($$select public.platform_billing_charge_prepare((select id from b))$$, '42501', null, 'nem gera cobranças');
select throws_ok($$select public.platform_billing_set_customer((select id from b), 'cus_123')$$, '42501', null, 'nem troca o cliente do Asaas');
select throws_ok($$select * from public.tenant_charges$$, '42501', null, 'nem lê a tabela de cobranças');
select is((public.my_subscription() ->> 'auto_billing')::boolean, false, 'locadora começa sem cobrança automática');
select pg_temp.su();

-- -----------------------------------------------------------------------------
-- Geração da cobrança
-- -----------------------------------------------------------------------------
select ok(not exists (select 1 from public.platform_billing_due_tenants() x where x = (select id from b)),
  'sem cliente no Asaas: nada a cobrar');
select throws_ok($$select public.platform_billing_set_customer((select id from b), 'abc')$$, '22023', null, 'id de cliente inválido é recusado');
select lives_ok($$select public.platform_billing_set_customer((select id from b), 'cus_000019')$$, 'cobrança automática ativada');
select ok(exists (select 1 from public.platform_billing_due_tenants() x where x = (select id from b)),
  'teste acabando em 3 dias (antecedência de 7): locadora a cobrar');

create temp table ch as select public.platform_billing_charge_prepare((select id from b)) as j;
select is((select (j ->> 'amount')::numeric from ch), 59.80, 'valor = 2 veículos × R$ 29,90, calculado no banco');
select is((select (j ->> 'due_date')::date from ch), private.today_br() + 3, 'vence no último dia do teste');
select is((select j ->> 'status' from ch), 'criando', 'cobrança em criação');
select is((select (j ->> 'created')::boolean from ch), true, 'cobrança nova');
select is((select public.platform_billing_charge_prepare((select id from b)) ->> 'id' from ch), (select j ->> 'id' from ch),
  'chamar de novo devolve a mesma cobrança em aberto (nunca duas)');

select lives_ok($$select public.platform_billing_charge_created((select (j ->> 'id')::uuid from ch), 'pay_000019', 'https://sandbox.asaas.com/i/19', null, 'UNDEFINED')$$,
  'registra o id da cobrança no Asaas');
select is((select status from public.tenant_charges where external_id = 'pay_000019'), 'pendente', 'cobrança pendente');
select ok(not exists (select 1 from public.platform_billing_due_tenants() x where x = (select id from b)),
  'com cobrança em aberto: não gera outra');

select pg_temp.login('00000000-0000-0000-0000-0000000019b1');
select is(public.my_subscription() -> 'open_charge' ->> 'invoice_url', 'https://sandbox.asaas.com/i/19', 'administrador da locadora vê a fatura');
select pg_temp.login('00000000-0000-0000-0000-0000000019b2');
select is(public.my_subscription() -> 'open_charge', 'null'::jsonb, 'operador não vê a fatura');
select pg_temp.su();

-- -----------------------------------------------------------------------------
-- Webhook
-- -----------------------------------------------------------------------------
select is(public.platform_billing_webhook('evt_19_1', 'PAYMENT_RECEIVED',
  jsonb_build_object('id', 'pay_000019', 'value', 59.80, 'netValue', 57.81, 'billingType', 'PIX', 'status', 'RECEIVED',
                     'paymentDate', private.today_br()::text, 'externalReference', (select j ->> 'id' from ch))), 'pago',
  'pagamento confirmado pelo Asaas');
select is((select paid_until from public.tenants where id = (select id from b)),
  ((private.today_br() + 3) + interval '1 month')::date - 1,
  'período pago começa no fim do teste e cobre um mês');
select is((select method from public.tenant_payments where tenant_id = (select id from b)), 'pix', 'forma de pagamento vem do Asaas');
select is(public.platform_billing_webhook('evt_19_1', 'PAYMENT_RECEIVED', '{"id":"pay_000019"}'::jsonb), 'duplicado',
  'o mesmo evento não é processado duas vezes');
select is(public.platform_billing_webhook('evt_19_2', 'PAYMENT_CONFIRMED', '{"id":"pay_000019","value":59.80}'::jsonb), 'ja_pago',
  'confirmação depois do recebimento não registra outro pagamento');
select is((select count(*)::int from public.tenant_payments where tenant_id = (select id from b)), 1, 'um único pagamento');
select is(public.platform_billing_webhook('evt_19_3', 'PAYMENT_RECEIVED', '{"id":"pay_outra_conta"}'::jsonb), 'ignorado',
  'cobrança desconhecida é ignorada');

select is(public.platform_billing_webhook('evt_19_4', 'PAYMENT_REFUNDED', '{"id":"pay_000019"}'::jsonb), 'estornada',
  'estorno no Asaas desfaz o pagamento');
select is((select paid_until from public.tenants where id = (select id from b)), null, 'e volta o período pago');

-- Pagamento registrado pelo painel continua funcionando (função compartilhada).
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000019f1', 'plataforma19@teste.local', '{"platform_admin":true}', '{"full_name":"Plataforma"}');
select pg_temp.login('00000000-0000-0000-0000-0000000019f1');
select lives_ok($$select public.platform_record_payment((select id from b), 59.80, private.today_br(), 1)$$, 'painel registra pagamento manual');
select is(public.platform_tenant((select id from b)) -> 'charges' -> 0 ->> 'status', 'estornada', 'painel lista as cobranças da locadora');
select is((select count(*)::int from public.platform_open_charges((select id from b))), 0, 'sem cobrança em aberto');
select lives_ok($$select public.platform_settings_update(29.90, 7, 5, null, 'adm@teste.local', null, 10)$$, 'antecedência configurável');

select pg_temp.su();
select is((select charge_days_before from public.platform_settings), 10::smallint, 'antecedência salva');
select is(private.assign_definer_owner(), 0, 'funções novas com o dono correto');

select * from finish();
rollback;
