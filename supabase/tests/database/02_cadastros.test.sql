-- Testes dos cadastros (Fase 2): RLS, validações, exclusão lógica, status do veículo e histórico.
-- Executar: pnpm test:db   (supabase test db)
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(32);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000b1', 'admin2@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Cadastros"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'gerente2@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Cadastros"}'),
  ('00000000-0000-0000-0000-0000000000b3', 'operador2@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Cadastros"}'),
  ('00000000-0000-0000-0000-0000000000b4', 'inativo2@teste.local',  '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Inativo Cadastros"}');
update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000000b4';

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
-- Funções de validação
-- -----------------------------------------------------------------------------
select ok(private.is_valid_cpf('52998224725'), 'CPF válido');
select ok(not private.is_valid_cpf('52998224724'), 'CPF com DV errado');
select ok(not private.is_valid_cpf('11111111111'), 'CPF com dígitos repetidos');
select ok(private.is_valid_renavam('01234567897'), 'Renavam válido');
select ok(not private.is_valid_renavam('00000000000'), 'Renavam com dígitos repetidos');
select is(private.normalize_search('João Ávila'), 'joao avila', 'busca sem acentos e minúscula');

-- -----------------------------------------------------------------------------
-- Anônimo e usuário inativo
-- -----------------------------------------------------------------------------
set local role anon;
select throws_ok('select * from public.drivers', '42501', null, 'anon não lê motoristas');
select throws_ok('select * from public.vehicles', '42501', null, 'anon não lê veículos');
reset role;

select pg_temp.login('00000000-0000-0000-0000-0000000000b4');
select is((select count(*)::int from public.drivers), 0, 'usuário inativo não vê motoristas');
select throws_ok(
  $$insert into public.vehicles (brand, model, manufacture_year, model_year, color, plate, fuel)
    values ('Fiat', 'Argo', 2023, 2023, 'Branco', 'TST1A11', 'flex')$$,
  '42501', null, 'usuário inativo não cadastra veículo'
);
select pg_temp.logout();

-- -----------------------------------------------------------------------------
-- Operador: cadastra, valida e não exclui
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b3');

select lives_ok(
  $$insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date)
    values ('00000000-0000-0000-0000-0000000000d1', 'Teste da Silva', '52998224725', current_date - interval '30 years',
            '+5511987654321', '02650306461', 'B', current_date + 400)$$,
  'operador cadastra motorista'
);
select is(
  (select created_by from public.drivers where id = '00000000-0000-0000-0000-0000000000d1'),
  '00000000-0000-0000-0000-0000000000b3'::uuid,
  'created_by preenchido pelo banco'
);
select throws_ok(
  $$insert into public.drivers (full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date)
    values ('Outro Teste', '52998224725', '1990-01-01', '+5511987654322', '12345678900', 'B', '2030-01-01')$$,
  '23505', null, 'CPF duplicado é recusado'
);
select throws_ok(
  $$insert into public.drivers (full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date)
    values ('Menor Teste', '98765432100', current_date - interval '17 years', '+5511987654323', '12345678901', 'B', '2030-01-01')$$,
  '23514', null, 'motorista menor de 18 anos é recusado'
);
select throws_ok(
  $$insert into public.drivers (full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date)
    values ('Cpf Errado', '52998224724', '1990-01-01', '+5511987654324', '12345678902', 'B', '2030-01-01')$$,
  '23514', null, 'CPF inválido é recusado pelo banco'
);
select throws_ok(
  $$update public.drivers set status = 'bloqueado' where id = '00000000-0000-0000-0000-0000000000d1'$$,
  '23514', null, 'bloqueio exige motivo'
);
select throws_ok(
  $$update public.drivers set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000d1'$$,
  '42501', null, 'operador não exclui motorista'
);

select lives_ok(
  $$insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel)
    values ('00000000-0000-0000-0000-0000000000e1', 'Fiat', 'Argo', 2023, 2024, 'Branco', 'TST1A11', '13579246800', 'flex')$$,
  'operador cadastra veículo'
);
select throws_ok(
  $$insert into public.vehicles (brand, model, manufacture_year, model_year, color, plate, fuel)
    values ('Fiat', 'Mobi', 2023, 2023, 'Preto', 'tst-1a12', 'flex')$$,
  '23514', null, 'placa fora do padrão normalizado é recusada'
);
select throws_ok(
  $$insert into public.vehicles (brand, model, manufacture_year, model_year, color, plate, fuel, status)
    values ('Fiat', 'Mobi', 2023, 2023, 'Preto', 'TST1A13', 'flex', 'locado')$$,
  'P0001', null, 'veículo não nasce locado'
);
select throws_ok(
  $$update public.vehicles set status = 'locado' where id = '00000000-0000-0000-0000-0000000000e1'$$,
  'P0001', null, 'status locado só pelas locações'
);

-- Documento com caminho de outro registro é recusado
select throws_ok(
  $$insert into public.driver_documents (driver_id, kind, storage_path, mime_type, size_bytes)
    values ('00000000-0000-0000-0000-0000000000d1', 'cnh_frente', 'outro-id/cnh_frente/x.jpg', 'image/jpeg', 100)$$,
  '23514', null, 'caminho do documento precisa começar pelo id do motorista'
);
select lives_ok(
  $$insert into public.driver_documents (id, driver_id, kind, storage_path, mime_type, size_bytes)
    values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', 'cnh_frente',
            '00000000-0000-0000-0000-0000000000d1/cnh_frente/00000000-0000-0000-0000-000000000001.jpg', 'image/jpeg', 100)$$,
  'operador registra documento'
);
delete from public.driver_documents where id = '00000000-0000-0000-0000-0000000000f1';
select is(
  (select count(*)::int from public.driver_documents where id = '00000000-0000-0000-0000-0000000000f1'),
  1, 'operador não remove documento'
);

-- Categorias: operador lê, não cria
select ok((select count(*) from public.maintenance_categories) >= 18, 'operador lê categorias de manutenção');
select throws_ok(
  $$insert into public.maintenance_categories (name, kind) values ('Categoria do operador', 'corretiva')$$,
  '42501', null, 'operador não cria categoria'
);
select pg_temp.logout();

-- -----------------------------------------------------------------------------
-- Gerente: exclui logicamente; registro excluído fica congelado
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');

delete from public.driver_documents where id = '00000000-0000-0000-0000-0000000000f1';
select is(
  (select count(*)::int from public.driver_documents where id = '00000000-0000-0000-0000-0000000000f1'),
  0, 'gerente remove documento'
);
select lives_ok(
  $$update public.vehicles set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000e1'$$,
  'gerente exclui veículo (lógico)'
);
select throws_ok(
  $$update public.vehicles set color = 'Azul' where id = '00000000-0000-0000-0000-0000000000e1'$$,
  'P0001', null, 'veículo excluído não pode ser alterado'
);
select lives_ok(
  $$insert into public.vehicles (brand, model, manufacture_year, model_year, color, plate, renavam, fuel)
    values ('Fiat', 'Argo', 2023, 2024, 'Branco', 'TST1A11', '13579246800', 'flex')$$,
  'placa e Renavam de veículo excluído podem ser reutilizados'
);
select pg_temp.logout();

-- -----------------------------------------------------------------------------
-- Histórico por registro
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b3');
select ok(
  exists(select 1 from public.record_history('drivers', '00000000-0000-0000-0000-0000000000d1') where action = 'INSERT'),
  'equipe lê o histórico do motorista (cadastro auditado)'
);
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000b4');
select throws_ok(
  $$select * from public.record_history('drivers', '00000000-0000-0000-0000-0000000000d1')$$,
  '42501', null, 'usuário inativo não lê histórico'
);
select pg_temp.logout();

select * from finish();
rollback;
