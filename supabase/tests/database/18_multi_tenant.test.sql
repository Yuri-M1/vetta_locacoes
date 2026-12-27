-- Multi-tenant: isolamento entre locadoras, assinatura (teste de 7 dias, bloqueio, pagamento)
-- e painel da plataforma.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(49);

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

-- Locadora A = legado (Vetta). Locadora B = cadastro novo.
select lives_ok($$select public.tenant_signup('Locadora Beta', 'dono18@teste.local', repeat('a', 64))$$, 'cadastro cria a locadora B');
create temp table b as select id from public.tenants where owner_email = 'dono18@teste.local';
grant select on b to authenticated;

-- Como o Auth em produção: sem locadora fixada na sessão.
select set_config('app.tenant_id', '', false);
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000018a1', 'admin18a@teste.local', '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Admin A"}'),
  ('00000000-0000-0000-0000-0000000018b1', 'dono18@teste.local', json_build_object('role', 'admin', 'tenant_id', (select id from b))::jsonb, '{"full_name":"Dono B"}'),
  ('00000000-0000-0000-0000-0000000018b3', 'operador18b@teste.local', json_build_object('role', 'operador', 'tenant_id', (select id from b))::jsonb, '{"full_name":"Operador B"}'),
  ('00000000-0000-0000-0000-0000000018c1', 'semlocadora18@teste.local', '{"role":"admin"}', '{"full_name":"Sem locadora"}'),
  ('00000000-0000-0000-0000-0000000018f1', 'plataforma18@teste.local', '{"platform_admin":true}', '{"full_name":"Plataforma"}');

select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select is((select owner_id from public.tenants where id = (select id from b)), '00000000-0000-0000-0000-0000000018b1'::uuid,
  'o primeiro usuário vira o responsável pela locadora');
select is((select tenant_id from public.profiles where id = '00000000-0000-0000-0000-0000000018f1'), null,
  'administrador da plataforma não pertence a nenhuma locadora');
select ok(exists (select 1 from public.platform_admins where user_id = '00000000-0000-0000-0000-0000000018f1'), 'administrador da plataforma registrado');

-- Dados iniciais da locadora nova
select is((select count(*)::int from public.vehicle_types where tenant_id = (select id from b)), 3, 'locadora nova recebe os tipos de veículo padrão');
select is((select count(*)::int from public.maintenance_categories where tenant_id = (select id from b)), 19, 'e as categorias de manutenção padrão');
select is((select count(*)::int from public.contract_templates where tenant_id = (select id from b) and is_current), 2,
  'e um modelo de contrato vigente por tipo');
select is((select trade_name from public.company_settings where tenant_id = (select id from b)), 'Locadora Beta', 'e a ficha da empresa com o nome informado');

-- Cadastro: e-mail repetido e limite por conexão
select throws_ok($$select public.tenant_signup('Outra', 'dono18@teste.local', repeat('b', 64))$$, 'RT409', null, 'e-mail já cadastrado é recusado');
select public.tenant_signup('Spam ' || g, 'spam' || g || '@teste.local', repeat('c', 64)) from generate_series(1, 5) g;
select throws_ok($$select public.tenant_signup('Spam 6', 'spam6@teste.local', repeat('c', 64))$$, 'RT429', null, 'no máximo 5 cadastros por hora por conexão');

-- Dados da locadora A
insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date, status) values
  ('00000000-0000-0000-0000-0000000018d1', 'Motorista A', '52998224725', '1990-01-01', '+5511900000181', '90000000181', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, fuel, odometer_km, acquisition_value) values
  ('00000000-0000-0000-0000-0000000018e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'TNT8A01', 'flex', 1000, 50000);
insert into storage.objects (bucket_id, name) values ('drivers', '00000000-0000-0000-0000-0000000018d1/cnh/a.pdf');

-- -----------------------------------------------------------------------------
-- Isolamento
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000018b1');
select is((select count(*)::int from public.drivers where id = '00000000-0000-0000-0000-0000000018d1'), 0, 'B não vê motorista de A');
select is((select count(*)::int from public.vehicles where tenant_id <> (select id from b)), 0, 'B só vê os próprios veículos');
select is((select trade_name from public.company_settings where id = 1), 'Locadora Beta', '"where id = 1" devolve a ficha da própria locadora');
select is((select count(*)::int from public.company_settings), 1, 'cada locadora vê uma única ficha de empresa');
select lives_ok($$insert into public.drivers (full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date, status)
  values ('Motorista B', '52998224725', '1991-01-01', '+5511900000182', '90000000181', 'B', private.today_br() + 365, 'ativo')$$,
  'mesmo CPF e CNH podem existir em locadoras diferentes');
select throws_ok($$insert into public.vehicles (tenant_id, brand, model, manufacture_year, model_year, color, plate, fuel)
  values ('00000000-0000-4000-a000-000000000001', 'VW', 'Gol', 2020, 2020, 'Prata', 'TNT8A02', 'flex')$$,
  '42501', null, 'B não grava registro em nome de A');
update public.vehicles set color = 'Preto' where id = '00000000-0000-0000-0000-0000000018e1';
select throws_ok($$select public.vehicle_payback('00000000-0000-0000-0000-0000000018e1')$$, 'P0002', null,
  'funções do banco (SECURITY DEFINER) também não enxergam A');
select is((select count(*)::int from storage.objects where bucket_id = 'drivers' and name like '00000000-0000-0000-0000-0000000018d1/%'), 0,
  'B não lê arquivos de A no Storage');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('drivers', '00000000-0000-0000-0000-0000000018d1/cnh/b.pdf')$$,
  '42501', null, 'B não envia arquivo para registro de A');
select lives_ok($$insert into public.expenses (category, description, competence_date, amount) values ('seguro', 'Seguro B', private.today_br(), 100)$$,
  'B lança despesa');
select is((select number::int from public.expenses where description = 'Seguro B'), 1, 'a numeração começa do 1 em cada locadora');
select is((select count(*)::int from public.profiles), 2, 'B vê apenas os usuários da própria locadora');
select throws_ok($$select public.platform_tenants()$$, '42501', null, 'locadora não acessa o painel da plataforma');

select pg_temp.su();
select is((select color from public.vehicles where id = '00000000-0000-0000-0000-0000000018e1'), 'Branco', 'atualização de B não alcança A');

-- Sem locadora: não vê nada
select pg_temp.login('00000000-0000-0000-0000-0000000018c1');
select is((select count(*)::int from public.vehicles), 0, 'usuário sem locadora não vê dados');

-- -----------------------------------------------------------------------------
-- Assinatura
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000018b1');
select is(public.my_subscription() ->> 'state', 'teste', 'locadora nova começa no teste gratuito');
select ok((public.my_subscription() ->> 'trial_ends_at')::timestamptz between now() + interval '6 days 23 hours' and now() + interval '7 days 1 minute',
  'o teste dura 7 dias a partir do cadastro');

select pg_temp.su();
update public.tenants set trial_ends_at = now() - interval '1 minute' where id = (select id from b);
select pg_temp.login('00000000-0000-0000-0000-0000000018b1');
select is(public.my_subscription() ->> 'state', 'teste_expirado', 'depois do 7º dia sem pagamento: teste expirado');
select is((select count(*)::int from public.drivers), 0, 'acesso bloqueado: nenhum dado aparece');
select throws_ok($$insert into public.expenses (category, description, competence_date, amount) values ('seguro', 'Bloqueado', private.today_br(), 1)$$,
  '42501', null, 'acesso bloqueado: nada é gravado');
select is((select count(*)::int from public.profiles), 1, 'com o acesso bloqueado, o usuário ainda lê o próprio perfil');

-- Pagamento registrado pela plataforma libera o acesso
select pg_temp.login('00000000-0000-0000-0000-0000000018f1');
select is((select count(*)::int from public.drivers), 0, 'plataforma não lê dados das locadoras');
select is((select count(*)::int from public.platform_tenants() where id = (select id from b) and drivers = 1 and users = 2 and state = 'teste_expirado'), 1,
  'painel mostra a locadora com contagens e situação');
select lives_ok($$select public.platform_record_payment((select id from b), 99.90, private.today_br(), 1)$$, 'plataforma registra a mensalidade');
select is((public.platform_tenant((select id from b)) ->> 'paid_until')::date, (private.today_br() + interval '1 month')::date - 1,
  'o pagamento cobre um mês a partir de hoje');

select pg_temp.login('00000000-0000-0000-0000-0000000018b1');
select is(public.my_subscription() ->> 'state', 'em_dia', 'pagamento em dia');
select is((select count(*)::int from public.drivers), 1, 'acesso liberado novamente');

select pg_temp.su();
update public.tenants set paid_until = private.today_br() - 3 where id = (select id from b);
select is(private.tenant_has_access((select id from b)), true, 'atrasada dentro da tolerância (5 dias): acesso mantido');
update public.tenants set paid_until = private.today_br() - 6 where id = (select id from b);
select is(private.tenant_has_access((select id from b)), false, 'passada a tolerância: bloqueada');

select pg_temp.login('00000000-0000-0000-0000-0000000018f1');
select is((public.platform_overview() -> 'by_state' ->> 'bloqueada')::int >= 1, true, 'visão geral conta as locadoras bloqueadas');

-- Mensalidade = preço por veículo × veículos cadastrados (sem excluídos e vendidos), mínimo 1.
select is((public.platform_tenant((select id from b)) ->> 'effective_price')::numeric, 29.90, 'sem veículos: cobra o mínimo de 1 veículo');
select pg_temp.su();
select set_config('app.tenant_id', (select id from b)::text, false);
insert into public.vehicles (tenant_id, brand, model, manufacture_year, model_year, color, plate, fuel) values
  ((select id from b), 'Teste', 'Um', 2024, 2024, 'Prata', 'TST1A11', 'flex'),
  ((select id from b), 'Teste', 'Dois', 2024, 2024, 'Prata', 'TST1A12', 'flex'),
  ((select id from b), 'Teste', 'Três', 2024, 2024, 'Prata', 'TST1A13', 'flex');
update public.vehicles set deleted_at = now() where plate = 'TST1A13';
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select pg_temp.login('00000000-0000-0000-0000-0000000018f1');
select is((public.platform_tenant((select id from b)) ->> 'effective_price')::numeric, 59.80, 'dois veículos ativos × R$ 29,90');
select lives_ok($$select public.platform_tenant_update((select id from b), 'Locadora Beta', 25, now() + interval '1 day', false, null)$$,
  'plataforma negocia o preço por veículo');
select lives_ok($$select public.platform_tenant_suspend((select id from b), true, 'Teste de suspensão')$$, 'plataforma suspende a locadora');
select is(private.tenant_has_access((select id from b)), false, 'suspensa: sem acesso');

-- -----------------------------------------------------------------------------
-- Estrutura
-- -----------------------------------------------------------------------------
select pg_temp.su();
select is(private.assign_definer_owner(), 0, 'toda função SECURITY DEFINER pertence a rt_definer, exceto as isentas');
select is((select count(*)::int from pg_policies where schemaname = 'public' and roles::text ~ 'anon|public'), 0,
  'nenhuma política para anon nas tabelas (rt_definer herda anon)');

-- Exclusão da locadora: cascata em todas as tabelas, inclusive as auditadas.
-- Como o Auth/service role em produção: sem locadora fixada na sessão.
select set_config('app.tenant_id', '', false);
select lives_ok($$delete from public.tenants where id = (select id from b)$$, 'locadora excluída com seus dados');
select is((select count(*)::int from public.drivers where tenant_id = (select id from b)), 0, 'nenhum dado da locadora excluída fica para trás');

select * from finish();
rollback;
