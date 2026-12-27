-- E-mails automáticos: o que fica pendente, reserva sem duplicidade, novas tentativas e permissões.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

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
select public.tenant_signup('Locadora E-mail', 'dono20@teste.local', repeat('2', 64));
create temp table b as select id from public.tenants where owner_email = 'dono20@teste.local';
grant select on b to authenticated;
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000020b1', 'dono20@teste.local', json_build_object('role', 'admin', 'tenant_id', (select id from b))::jsonb, '{"full_name":"Dono 20"}'),
  ('00000000-0000-0000-0000-0000000020b2', 'socia20@teste.local', json_build_object('role', 'admin', 'tenant_id', (select id from b))::jsonb, '{"full_name":"Sócia 20"}'),
  ('00000000-0000-0000-0000-0000000020b3', 'operador20@teste.local', json_build_object('role', 'operador', 'tenant_id', (select id from b))::jsonb, '{"full_name":"Operador 20"}');

-- Permissões
select pg_temp.login('00000000-0000-0000-0000-0000000020b1');
select throws_ok($$select * from public.platform_email_pending(10)$$, '42501', null, 'usuário não lista os e-mails pendentes');
select throws_ok($$select public.platform_email_claim((select id from b), 'boas_vindas', '1', '{}')$$, '42501', null, 'nem reserva envios');
select throws_ok($$select * from public.tenant_emails$$, '42501', null, 'nem lê o registro de e-mails');
select pg_temp.su();

-- Boas-vindas
create temp table w as select * from public.platform_email_pending(200) where tenant_id = (select id from b) and kind = 'boas_vindas';
select is((select count(*)::int from w), 1, 'cadastro novo: boas-vindas pendente');
select is((select recipients from w), array['dono20@teste.local', 'socia20@teste.local'], 'destinatários: administradores ativos (operador fica de fora)');
select is((select data ->> 'tenant_name' from w), 'Locadora E-mail', 'com o nome da locadora');
select ok(not exists (select 1 from public.platform_email_pending(200) where tenant_id = '00000000-0000-4000-a000-000000000001' and kind = 'boas_vindas'),
  'locadora legada não recebe boas-vindas');

create temp table c1 as select public.platform_email_claim((select id from b), 'boas_vindas', '1', array['dono20@teste.local']) as id;
select isnt((select id from c1), null, 'reserva o envio');
select is(public.platform_email_claim((select id from b), 'boas_vindas', '1', array['dono20@teste.local']), null,
  'segunda reserva simultânea é recusada (nunca dois envios)');
select is((select count(*)::int from public.platform_email_pending(200) where tenant_id = (select id from b) and kind = 'boas_vindas'), 0,
  'em envio: some da lista de pendentes');

-- Falha: volta para a fila até 3 tentativas
select public.platform_email_result((select id from c1), false, null, 'Resend indisponível');
select is((select count(*)::int from public.platform_email_pending(200) where tenant_id = (select id from b) and kind = 'boas_vindas'), 1,
  'falha: volta a ficar pendente');
select isnt(public.platform_email_claim((select id from b), 'boas_vindas', '1', array['dono20@teste.local']), null, 'segunda tentativa');
select public.platform_email_result((select id from c1), false, null, 'Resend indisponível');
select isnt(public.platform_email_claim((select id from b), 'boas_vindas', '1', array['dono20@teste.local']), null, 'terceira tentativa');
select public.platform_email_result((select id from c1), false, null, 'Resend indisponível');
select is((select count(*)::int from public.platform_email_pending(200) where tenant_id = (select id from b) and kind = 'boas_vindas'), 0,
  'depois de 3 falhas, desiste');
select is(public.platform_email_claim((select id from b), 'boas_vindas', '1', array['dono20@teste.local']), null, 'e não reserva mais');

-- Pagamento recebido
select private.platform_apply_payment((select id from b), 89.70, private.today_br(), 1, null, 'pix', null);
create temp table pay as select * from public.platform_email_pending(200) where tenant_id = (select id from b) and kind = 'pagamento_recebido';
select is((select count(*)::int from pay), 1, 'pagamento registrado: comprovante pendente');
select is((select (data ->> 'amount')::numeric from pay), 89.70, 'com o valor pago');
select lives_ok($$select public.platform_email_result(public.platform_email_claim((select id from b), 'pagamento_recebido', (select ref from pay), (select recipients from pay)), true, 'msg_1', null)$$,
  'enviado com sucesso');
select is((select count(*)::int from public.platform_email_pending(200) where tenant_id = (select id from b) and kind = 'pagamento_recebido'), 0,
  'enviado: não sai de novo');

select is(private.assign_definer_owner(), 0, 'funções novas com o dono correto');

select * from finish();
rollback;
