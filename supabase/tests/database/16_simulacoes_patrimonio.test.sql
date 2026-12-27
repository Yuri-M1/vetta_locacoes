-- Simulações: patrimônio da locação (lucro acumulado + veículo depreciado) × aplicação (juros compostos).
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(18);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000c6a2', 'gerente16@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Patrimônio"}'),
  ('00000000-0000-0000-0000-00000000c6a3', 'operador16@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Patrimônio"}');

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
-- Estrutura
-- -----------------------------------------------------------------------------
select col_default_is('public', 'rental_simulations', 'depreciation_annual_pct', '10.00', 'Desvalorização padrão: 10% ao ano');
select ok((select 'security_invoker=true' = any (c.reloptions) from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = 'rental_simulation_results'), 'Visão de resultados recriada respeitando a RLS');
select ok((select 'security_invoker=true' = any (c.reloptions) from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = 'rental_simulation_type_summary'), 'Resumo por tipo recriado respeitando a RLS');

set local role anon;
select throws_ok($$ select * from public.rental_simulation_projection(gen_random_uuid(), 12) $$, '42501', null, 'Anônimo não chama a projeção');
reset role;

-- -----------------------------------------------------------------------------
-- Exemplo de referência (o mesmo de 13_simulacoes): compra R$ 100.000, lucro R$ 2.403,57/mês, payback 42.
--   Veículo no mês 42 = 100.000 × 0,9^3,5 = 69.159,01; locação = 2.403,57 × 42 + 69.159,01 = 170.108,95.
--   Aplicação = 100.000 × 1,01^42 = 151.878,99; diferença = +18.229,96.
--   Mês 113: locação 308.681,47 > aplicação 307.833,04; mês 114: 310.760,91 < 310.911,37 (aplicação passa).
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000c6a2');
insert into public.rental_simulations (id, vehicle_model, model_year, app_category, fipe_value, purchase_price,
  ipva_annual, licensing_annual, insurance_annual, tracker_annual, oil_annual, tires_annual, other_costs, weekly_rent, idle_days_month)
values ('00000000-0000-0000-0000-00000000c161', 'Toyota Corolla XEi', 2023, 'Uber Comfort', 110000, 100000,
  4000, 200, 6000, 600, 1200, 2400,
  '[{"label":"Lavagem","amount":50,"frequency":"mensal"},{"label":"Fundo de reserva","amount":10,"frequency":"percentual"}]',
  1000, 2);

select is((select depreciation_annual_pct from public.rental_simulations where id = '00000000-0000-0000-0000-00000000c161'), 10.00::numeric(5,2),
  'Simulação nova recebe a desvalorização padrão');

select results_eq(
  $$ select payback_months, payback_vehicle_value, payback_rental_wealth, payback_benchmark_wealth, payback_wealth_diff
       from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c161' $$,
  $$ values (42, 69159.01::numeric, 170108.95::numeric, 151878.99::numeric, 18229.96::numeric) $$,
  'No payback: veículo depreciado, patrimônio da locação, aplicação e diferença');
select results_eq(
  $$ select wealth_lead_month, wealth_overtake_month from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c161' $$,
  $$ values (1, 114) $$,
  'Locação à frente desde o mês 1; a aplicação passa no mês 114');

select results_eq(
  $$ select vehicle_value, rental_wealth, benchmark_wealth, benchmark
       from public.rental_simulation_projection('00000000-0000-0000-0000-00000000c161', 24) where month = 12 $$,
  $$ values (90000.00::numeric, 118842.84::numeric, 112682.50::numeric, 12682.50::numeric) $$,
  'Projeção do mês 12: veículo com 10% a menos, locação e aplicação');
select results_eq(
  $$ select vehicle_value, rental_wealth, benchmark_wealth from public.rental_simulation_projection('00000000-0000-0000-0000-00000000c161', 24) where month = 0 $$,
  $$ values (100000.00::numeric, 100000.00::numeric, 100000.00::numeric) $$,
  'No mês da compra os dois patrimônios são o valor de compra');
select ok((select rental_wealth < benchmark_wealth from public.rental_simulation_projection('00000000-0000-0000-0000-00000000c161', 120) where month = 114)
      and (select rental_wealth > benchmark_wealth from public.rental_simulation_projection('00000000-0000-0000-0000-00000000c161', 120) where month = 113),
  'Projeção confirma o mês da virada');

-- Sem desvalorização e sem juros, a locação nunca é alcançada.
update public.rental_simulations set depreciation_annual_pct = 0, benchmark_rate = 0 where id = '00000000-0000-0000-0000-00000000c161';
select results_eq(
  $$ select payback_vehicle_value, payback_benchmark_wealth, wealth_lead_month, wealth_overtake_month
       from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c161' $$,
  $$ values (100000.00::numeric, 100000.00::numeric, 1, null::integer) $$,
  'Sem desvalorização nem juros: veículo vale a compra e a aplicação nunca passa');

select throws_ok($$ update public.rental_simulations set depreciation_annual_pct = 51 where id = '00000000-0000-0000-0000-00000000c161' $$,
  '23514', null, 'Desvalorização acima de 50% ao ano é recusada');
select throws_ok($$ update public.rental_simulations set depreciation_annual_pct = -1 where id = '00000000-0000-0000-0000-00000000c161' $$,
  '23514', null, 'Desvalorização negativa é recusada');

-- Prejuízo: sem payback e a aplicação fica sempre à frente.
update public.rental_simulations set weekly_rent = 100, depreciation_annual_pct = 15, benchmark_rate = 1 where id = '00000000-0000-0000-0000-00000000c161';
select results_eq(
  $$ select payback_months, payback_rental_wealth, payback_wealth_diff, wealth_lead_month, wealth_overtake_month
       from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c161' $$,
  $$ values (null::integer, null::numeric, null::numeric, null::integer, null::integer) $$,
  'Sem payback: sem patrimônio no payback e a locação nunca fica à frente');

-- Prévia (exemplo do pedido: R$ 68.000, R$ 500/semana): payback 47, aplicação passa no mês 82.
select is((select (p ->> 'payback_months')::integer || '|' || (p ->> 'payback_vehicle_value') || '|' || (p ->> 'payback_wealth_diff') || '|' ||
                  (p ->> 'wealth_overtake_month')
             from public.rental_simulation_preview(
               '{"purchase_price":68000,"weekly_rent":500,"idle_days_month":2,"benchmark_rate":1,"depreciation_annual_pct":10,
                 "insurance_annual":4000,"ipva_annual":2700}'::jsonb) p),
  '47|45008.24|5619.54|82', 'Prévia traz o patrimônio no payback e o mês da virada');
select is((select p ->> 'depreciation_annual_pct' from public.rental_simulation_preview('{"purchase_price":68000,"weekly_rent":500}'::jsonb) p),
  '0', 'Prévia sem desvalorização informada considera 0%');

-- Operador não vê simulações (a RLS da tabela vale na visão recriada).
select pg_temp.login('00000000-0000-0000-0000-00000000c6a3');
select is((select count(*)::integer from public.rental_simulation_results), 0, 'Operador não vê resultados de simulações');
select is((select count(*)::integer from public.rental_simulation_projection('00000000-0000-0000-0000-00000000c161', 12)), 0,
  'Operador não vê a projeção');

select pg_temp.logout();
select * from finish();
rollback;
