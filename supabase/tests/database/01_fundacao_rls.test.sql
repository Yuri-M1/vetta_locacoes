-- Testes de RLS e regras de segurança da fundação (pgTAP).
-- Executar: pnpm test:db   (supabase test db)
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(27);

-- -----------------------------------------------------------------------------
-- Usuários de teste (o trigger on_auth_user_created cria os perfis)
-- -----------------------------------------------------------------------------
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Teste"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'gerente@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Teste"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'operador@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Teste"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'inativo@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Inativo Teste"}'),
  -- tentativa de escalar privilégio via user_metadata: deve virar operador
  ('00000000-0000-0000-0000-0000000000a5', 'esperto@teste.local',  '{}',                  '{"full_name":"Esperto","role":"admin"}');

update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000000a4';
-- Isola o cenário: o admin de teste passa a ser o único administrador ativo
-- (o banco local pode conter usuários de demonstração).
update public.profiles set active = false
 where role = 'admin' and id <> '00000000-0000-0000-0000-0000000000a1';
-- Estado conhecido dos dados da empresa (independe do banco local)
update public.company_settings set legal_name = 'Base Teste' where id = 1;

select is(
  (select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a5'),
  'operador',
  'papel não pode vir de user_metadata (editável pelo usuário)'
);
select is(
  (select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
  'admin',
  'papel vem de app_metadata (definido apenas pela service role)'
);

select is(
  (select active from public.profiles where id = '00000000-0000-0000-0000-0000000000a5'),
  false,
  'conta sem papel definido pelo servidor (autocadastro) nasce inativa'
);
-- Fluxo do GoTrue: INSERT sem papel e, em seguida, UPDATE do app_metadata pela service role
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a6', 'novo@teste.local', '{}', '{"full_name":"Novo Gerente"}');
update auth.users set raw_app_meta_data = '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}' where id = '00000000-0000-0000-0000-0000000000a6';
select is(
  (select role::text || ':' || active::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a6'),
  'gerente:true',
  'papel atribuído pela service role ativa a conta'
);
update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000000a6';
update auth.users set raw_app_meta_data = '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}' where id = '00000000-0000-0000-0000-0000000000a6';
select is(
  (select role::text || ':' || active::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a6'),
  'operador:false',
  'troca posterior de papel não reativa conta desativada'
);

-- Helper para assumir a identidade de um usuário autenticado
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

-- -----------------------------------------------------------------------------
-- Anônimo
-- -----------------------------------------------------------------------------
set local role anon;
select throws_ok('select * from public.profiles', '42501', null, 'anon não lê profiles');
select throws_ok('select * from public.company_settings', '42501', null, 'anon não lê company_settings');
select throws_ok('select * from public.audit_logs', '42501', null, 'anon não lê audit_logs');
reset role;

-- -----------------------------------------------------------------------------
-- Operador
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');

select ok((select count(*) from public.profiles) >= 4, 'operador lista usuários internos');
select is((select count(*)::int from public.company_settings), 1, 'operador lê dados da empresa');

update public.company_settings set legal_name = 'Hack' where id = 1;
select pg_temp.logout();
select is((select legal_name from public.company_settings where id = 1), 'Base Teste', 'operador não altera dados da empresa');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');

select throws_ok(
  $$update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000a3'$$,
  '42501', null, 'operador não promove a si mesmo'
);
select lives_ok(
  $$update public.profiles set full_name = 'Operador Renomeado' where id = '00000000-0000-0000-0000-0000000000a3'$$,
  'operador altera o próprio nome'
);

update public.profiles set full_name = 'Invasão' where id = '00000000-0000-0000-0000-0000000000a2';
select pg_temp.logout();
select is((select full_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a2'), 'Gerente Teste', 'operador não altera perfil de terceiros');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');

select is((select count(*)::int from public.audit_logs), 0, 'operador não lê auditoria');
select throws_ok(
  $$insert into public.audit_logs (action) values ('FAKE')$$,
  '42501', null, 'operador não grava auditoria diretamente'
);
select lives_ok($$select public.log_event('teste.evento', 'profiles', null, '{"a":1}')$$, 'operador registra evento via log_event');
select throws_ok($$select public.log_event('INVALIDO', null, null, null)$$, '22023', null, 'log_event valida o formato da ação');

select throws_ok(
  $$insert into public.notifications (user_id, kind, title) values ('00000000-0000-0000-0000-0000000000a3', 'x.y', 'oi')$$,
  '42501', null, 'usuário não cria notificações'
);

-- -----------------------------------------------------------------------------
-- Usuário inativo
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.company_settings), 0, 'inativo não lê dados da empresa');
select is((select count(*)::int from public.profiles), 1, 'inativo vê apenas o próprio perfil');

-- -----------------------------------------------------------------------------
-- Gerente
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
update public.company_settings set legal_name = 'Gerente' where id = 1;
select pg_temp.logout();
select is((select legal_name from public.company_settings where id = 1), 'Base Teste', 'gerente não altera dados da empresa');

-- -----------------------------------------------------------------------------
-- Administrador
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
update public.company_settings set legal_name = 'Vetta Global Ltda' where id = 1;
select is((select legal_name from public.company_settings where id = 1), 'Vetta Global Ltda', 'admin altera dados da empresa');

select lives_ok(
  $$update public.profiles set role = 'gerente' where id = '00000000-0000-0000-0000-0000000000a3'$$,
  'admin altera papel de outro usuário'
);
select throws_ok(
  $$update public.profiles set role = 'operador' where id = '00000000-0000-0000-0000-0000000000a1'$$,
  'P0001', null, 'não é possível rebaixar o último administrador'
);
select ok((select count(*) from public.audit_logs where table_name = 'company_settings') >= 1, 'alteração da empresa foi auditada');
select is(
  (select changed_fields from public.audit_logs where table_name = 'company_settings' order by occurred_at desc limit 1),
  array['legal_name'],
  'auditoria registra apenas os campos alterados'
);

select * from finish();
rollback;
