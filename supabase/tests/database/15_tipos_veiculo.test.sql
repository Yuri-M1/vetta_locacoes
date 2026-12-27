-- Tipos de veículo: segurança, dados iniciais, tipo padrão, tipo inativo, comparação de simulações por tipo.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(26);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000d1a1', 'admin15@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Tipos"}'),
  ('00000000-0000-0000-0000-00000000d1a2', 'gerente15@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Tipos"}'),
  ('00000000-0000-0000-0000-00000000d1a3', 'operador15@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Tipos"}');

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

-- Estrutura e segurança ----------------------------------------------------------
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = 'vehicle_types'), 'RLS ligado em vehicle_types');
select has_trigger('public', 'vehicle_types', 'vehicle_types_set_updated_at', 'Trigger de updated_at');
select has_trigger('public', 'vehicle_types', 'vehicle_types_audit', 'Trigger de auditoria');
select ok((select 'security_invoker=true' = any (c.reloptions) from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = 'rental_simulation_type_summary'), 'Resumo por tipo respeita a RLS de quem consulta');

set local role anon;
select throws_ok($$ select * from public.vehicle_types $$, '42501', null, 'Anônimo não lê tipos de veículo');
reset role;

-- Dados iniciais -----------------------------------------------------------------
select results_eq(
  $$ select name, base_kind::text from public.vehicle_types where name in ('Veículo de passeio', 'Moto', 'Veículo utilitário') order by sort_order $$,
  $$ values ('Veículo de passeio', 'carro'), ('Moto', 'moto'), ('Veículo utilitário', 'utilitario') $$,
  'Tipos iniciais: passeio, moto e utilitário');
select is(private.default_vehicle_type(), (select id from public.vehicle_types where name = 'Veículo de passeio'), 'Tipo padrão: veículo de passeio');

-- Permissões ---------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000d1a3');
select is((select count(*)::int from public.vehicle_types where name = 'Moto'), 1, 'Operador lê os tipos (para cadastrar veículos)');
select throws_ok($$ insert into public.vehicle_types (name, base_kind) values ('Bicicleta elétrica', 'moto') $$, '42501', null, 'Operador não cria tipo');
select is_empty($$ update public.vehicle_types set name = 'Mudou' where name = 'Moto' returning id $$, 'Operador não altera tipo');
select throws_ok($$ delete from public.vehicle_types where name = 'Moto' $$, '42501', null, 'Ninguém exclui tipo (sem DELETE)');

select pg_temp.login('00000000-0000-0000-0000-00000000d1a2');
insert into public.vehicle_types (id, name, description, base_kind, sort_order)
values ('00000000-0000-0000-0000-00000000d171', '  Caminhão leve  ', 'Até 3,5 t.', 'caminhao', 40);
select is((select name || '|' || base_kind from public.vehicle_types where id = '00000000-0000-0000-0000-00000000d171'), 'Caminhão leve|caminhao',
  'Gerente cria tipo novo (nome aparado)');
select throws_ok($$ insert into public.vehicle_types (name) values ('caminhao LEVE') $$, '23505', null, 'Nome repetido (sem acento e maiúsculas) recusado');
select throws_ok($$ insert into public.vehicle_types (name) values ('X') $$, '23514', null, 'Nome curto recusado');
select pg_temp.logout();
select is((select count(*)::int from public.audit_logs where table_name = 'vehicle_types' and record_id = '00000000-0000-0000-0000-00000000d171'), 1,
  'Criação auditada');

-- Veículos -----------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000d1a3');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate)
values ('00000000-0000-0000-0000-00000000d181', 'Fiat', 'Argo', 2024, 2024, 'Prata', 'TPA1B23');
select is((select t.name from public.vehicles v join public.vehicle_types t on t.id = v.vehicle_type_id where v.id = '00000000-0000-0000-0000-00000000d181'),
  'Veículo de passeio', 'Sem tipo informado, vale o tipo padrão');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, vehicle_type_id, fuel)
values ('00000000-0000-0000-0000-00000000d182', 'Honda', 'CG 160 Fan', 2024, 2025, 'Vermelha', 'TPA2C34',
        (select id from public.vehicle_types where name = 'Moto'), 'flex');
select is((select t.base_kind::text from public.vehicles v join public.vehicle_types t on t.id = v.vehicle_type_id where v.id = '00000000-0000-0000-0000-00000000d182'),
  'moto', 'Operador cadastra moto');
select throws_ok($$ update public.vehicles set vehicle_type_id = null where id = '00000000-0000-0000-0000-00000000d182' $$, '23502', null, 'Tipo obrigatório');

select pg_temp.login('00000000-0000-0000-0000-00000000d1a2');
update public.vehicle_types set active = false where id = '00000000-0000-0000-0000-00000000d171';
select pg_temp.login('00000000-0000-0000-0000-00000000d1a3');
select throws_ok($$ update public.vehicles set vehicle_type_id = '00000000-0000-0000-0000-00000000d171' where id = '00000000-0000-0000-0000-00000000d181' $$,
  '23514', null, 'Tipo inativo não entra em troca');
select throws_ok($$ insert into public.vehicles (brand, model, manufacture_year, model_year, color, plate, vehicle_type_id)
                    values ('Hyundai', 'HR', 2024, 2024, 'Branca', 'TPA3D45', '00000000-0000-0000-0000-00000000d171') $$,
  '23514', null, 'Tipo inativo não entra em cadastro novo');

-- Veículo que já tem o tipo continua editável depois que o tipo é desativado.
select pg_temp.logout();
update public.vehicle_types set active = true where id = '00000000-0000-0000-0000-00000000d171';
update public.vehicles set vehicle_type_id = '00000000-0000-0000-0000-00000000d171' where id = '00000000-0000-0000-0000-00000000d181';
update public.vehicle_types set active = false where id = '00000000-0000-0000-0000-00000000d171';
select pg_temp.login('00000000-0000-0000-0000-00000000d1a3');
select lives_ok($$ update public.vehicles set color = 'Branca' where id = '00000000-0000-0000-0000-00000000d181' $$, 'Veículo com tipo inativo continua editável');
select pg_temp.logout();
select throws_ok($$ delete from public.vehicle_types where id = '00000000-0000-0000-0000-00000000d171' $$, '23503', null, 'Tipo em uso não some (FK restrict)');

-- Aplicativos de entrega no motorista -------------------------------------------
select lives_ok($$ insert into public.drivers (full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date, apps)
                   values ('Entregador Teste', '52998224725', '1995-01-01', '+5511988887777', '12345678900', 'A', current_date + 400, '{ifood,lalamove,mercado_livre}') $$,
  'Motorista aceita aplicativos de entrega');
select throws_ok($$ update public.drivers set apps = '{tiktok}' where cpf = '52998224725' $$, '23514', null, 'Aplicativo desconhecido recusado');

-- Simulações por tipo -----------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000d1a2');
insert into public.rental_simulations (vehicle_model, model_year, app_category, fipe_value, purchase_price, weekly_rent, idle_days_month)
values ('Onix 1.0', 2024, 'Uber', 90000, 85000, 800, 2);
insert into public.rental_simulations (vehicle_model, model_year, app_category, fipe_value, purchase_price, weekly_rent, idle_days_month, vehicle_type_id)
values ('CG 160', 2024, 'iFood', 18000, 17000, 280, 2, (select id from public.vehicle_types where name = 'Moto')),
       ('Pop 110', 2024, 'iFood', 12000, 11000, 220, 2, (select id from public.vehicle_types where name = 'Moto'));
select results_eq(
  $$ select vehicle_type_name, simulations from public.rental_simulation_type_summary
      where vehicle_type_name in ('Veículo de passeio', 'Moto') order by vehicle_type_name $$,
  $$ values ('Moto'::text, 2), ('Veículo de passeio'::text, 1) $$,
  'Resumo agrupa as simulações por tipo');
select is((select avg_profit_month from public.rental_simulation_type_summary where vehicle_type_name = 'Moto'),
  (select round(avg(r.profit_month), 2) from public.rental_simulation_results r join public.rental_simulations s on s.id = r.id
    join public.vehicle_types t on t.id = s.vehicle_type_id where t.name = 'Moto'),
  'Lucro médio por tipo vem do cálculo oficial');

select * from finish();
rollback;
