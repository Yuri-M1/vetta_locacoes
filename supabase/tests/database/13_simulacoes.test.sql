-- Simulações de locação: segurança, validação e cálculo oficial (lucro, rentabilidade, payback, aplicação).
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(34);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000c1a1', 'admin13@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Simulações"}'),
  ('00000000-0000-0000-0000-00000000c1a2', 'gerente13@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Simulações"}'),
  ('00000000-0000-0000-0000-00000000c1a3', 'operador13@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Simulações"}');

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
-- Estrutura e segurança
-- -----------------------------------------------------------------------------
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = 'rental_simulations'), 'RLS ligado em rental_simulations');
select ok((select 'security_invoker=true' = any (c.reloptions) from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = 'rental_simulation_results'), 'Visão de resultados respeita a RLS de quem consulta');
select has_trigger('public', 'rental_simulations', 'rental_simulations_set_updated_at', 'Trigger de updated_at');
select has_trigger('public', 'rental_simulations', 'rental_simulations_audit', 'Trigger de auditoria');

set local role anon;
select throws_ok($$ select * from public.rental_simulations $$, '42501', null, 'Anônimo não lê simulações');
select throws_ok($$ select public.rental_simulation_preview('{}'::jsonb) $$, '42501', null, 'Anônimo não calcula prévia');
reset role;

-- -----------------------------------------------------------------------------
-- Cadastro pelo gerente; exemplo de referência
--   Compra R$ 100.000, FIPE R$ 110.000, aluguel R$ 1.000/semana, 2 dias parados.
--   Anuais: IPVA 4.000, licenciamento 200, seguro 6.000, rastreador 600, óleo 1.200, pneus 2.400 = 14.400 (1.200/mês).
--   Outras: lavagem R$ 50/mês e fundo de reserva de 10% do aluguel.
--   Receita = 1.000 ÷ 7 × (30,4167 − 2) = 4.059,52; fundo = 405,95; despesas = 1.200 + 50 + 405,95 = 1.655,95.
--   Lucro = 2.403,57/mês (2,40% a.m.); payback = ⌈100.000 ÷ 2.403,57⌉ = 42; CDB 1% a.m. = 1.000/mês (12,68% a.a.).
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000c1a2');
insert into public.rental_simulations (id, vehicle_model, model_year, app_category, fipe_value, purchase_price,
  ipva_annual, licensing_annual, insurance_annual, tracker_annual, oil_annual, tires_annual, other_costs, weekly_rent, idle_days_month)
values ('00000000-0000-0000-0000-00000000c151', '  Toyota Corolla XEi  ', 2023, ' Uber Comfort ', 110000, 100000,
  4000, 200, 6000, 600, 1200, 2400,
  '[{"label":"Lavagem","amount":50,"frequency":"mensal"},{"label":"Fundo de reserva","amount":10,"frequency":"percentual"}]',
  1000, 2);

select is((select vehicle_model || '|' || app_category || '|' || created_by::text from public.rental_simulations where id = '00000000-0000-0000-0000-00000000c151'),
  'Toyota Corolla XEi|Uber Comfort|00000000-0000-0000-0000-00000000c1a2', 'Gerente cria simulação (textos aparados, autor gravado)');
select is((select benchmark_rate from public.rental_simulations where id = '00000000-0000-0000-0000-00000000c151'), 1.00::numeric(5,2),
  'Aplicação de referência padrão: 1% ao mês');

select results_eq(
  $$ select revenue_month, costs_month, profit_month, roi_month_pct, margin_pct
       from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c151' $$,
  $$ values (4059.52::numeric, 1655.95::numeric, 2403.57::numeric, 2.40::numeric, 59.21::numeric) $$,
  'Receita, despesas, lucro e rentabilidade mensais');
select results_eq(
  $$ select revenue_year, costs_year, profit_year, roi_year_pct
       from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c151' $$,
  $$ values (48714.24::numeric, 19871.42::numeric, 28842.82::numeric, 28.84::numeric) $$,
  'Valores anuais (despesas anuais pelo valor cheio)');
select is((select payback_months from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c151'), 42,
  'Payback no 42º mês');
select results_eq(
  $$ select benchmark_month, benchmark_year, benchmark_year_pct, benchmark_diff_month
       from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c151' $$,
  $$ values (1000.00::numeric, 12682.50::numeric, 12.68::numeric, 1403.57::numeric) $$,
  'Comparação com a aplicação a 1% a.m. (juros compostos no ano)');
select results_eq(
  $$ select min_weekly_rent, benchmark_weekly_rent, fipe_diff_pct, occupancy_pct
       from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c151' $$,
  $$ values (342.14::numeric, 615.84::numeric, 9.09::numeric, 93.42::numeric) $$,
  'Aluguel mínimo, aluguel que empata com a aplicação, compra × FIPE e ocupação');
select is((select jsonb_array_length(costs) from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c151'), 8,
  'Demonstrativo lista as 6 despesas anuais preenchidas e as 2 outras (suspensão zerada fica de fora)');
select is((select c ->> 'monthly' from public.rental_simulation_results r, jsonb_array_elements(r.costs) c
            where r.id = '00000000-0000-0000-0000-00000000c151' and c ->> 'label' = 'Fundo de reserva'), '405.95',
  'Fundo de reserva = 10% do aluguel recebido no mês');

-- Projeção acumulada para o gráfico.
select is((select count(*)::integer from public.rental_simulation_projection('00000000-0000-0000-0000-00000000c151', 36)), 37,
  'Projeção do mês 0 ao 36');
select results_eq(
  $$ select vehicle, benchmark, investment from public.rental_simulation_projection('00000000-0000-0000-0000-00000000c151', 36) where month = 12 $$,
  $$ values (28842.84::numeric, 12682.50::numeric, 100000.00::numeric) $$,
  'Mês 12: lucro acumulado do carro, rendimento acumulado da aplicação e investimento');
select ok((select vehicle >= investment from public.rental_simulation_projection('00000000-0000-0000-0000-00000000c151', 60) where month = 42)
      and (select vehicle < investment from public.rental_simulation_projection('00000000-0000-0000-0000-00000000c151', 60) where month = 41),
  'O lucro acumulado alcança o investimento exatamente no mês do payback');

-- Prévia: mesma regra, sem gravar.
select is((public.rental_simulation_preview('{"purchase_price":100000,"weekly_rent":1000,"idle_days_month":2,"ipva_annual":4000,"licensing_annual":200,"insurance_annual":6000,"tracker_annual":600,"oil_annual":1200,"tires_annual":2400,"benchmark_rate":1,"other_costs":[{"label":"Lavagem","amount":50,"frequency":"mensal"},{"label":"Fundo","amount":10,"frequency":"percentual"}]}'::jsonb) ->> 'profit_month'),
  '2403.57', 'Prévia calcula igual à simulação salva');
select is((public.rental_simulation_preview('{"purchase_price":50000,"weekly_rent":100,"insurance_annual":12000}'::jsonb) ->> 'payback_months'), null,
  'Sem payback quando o lucro mensal é negativo');
select throws_ok($$ select public.rental_simulation_preview('[]'::jsonb) $$, '22023', null, 'Prévia recusa dados que não são objeto');

-- Validação.
select throws_ok($$ update public.rental_simulations set other_costs = '[{"label":"X","amount":10,"frequency":"mensal"}]' where id = '00000000-0000-0000-0000-00000000c151' $$,
  '23514', null, 'Descrição de outra despesa com menos de 2 caracteres é recusada');
select throws_ok($$ update public.rental_simulations set other_costs = '[{"label":"Fundo","amount":10,"frequency":"semanal"}]' where id = '00000000-0000-0000-0000-00000000c151' $$,
  '23514', null, 'Periodicidade desconhecida é recusada');
select throws_ok($$ update public.rental_simulations set other_costs = '[{"label":"Fundo","amount":60,"frequency":"percentual"},{"label":"Taxa","amount":40,"frequency":"percentual"}]' where id = '00000000-0000-0000-0000-00000000c151' $$,
  '23514', null, 'Soma dos percentuais do aluguel precisa ficar abaixo de 100%');
select throws_ok($$ update public.rental_simulations set idle_days_month = 30 where id = '00000000-0000-0000-0000-00000000c151' $$,
  '23514', null, 'Dias parados precisam ser menos de 30');

-- Alteração pelo administrador: autor original preservado, quem alterou registrado; resultado recalculado.
select pg_temp.login('00000000-0000-0000-0000-00000000c1a1');
update public.rental_simulations set weekly_rent = 1200, created_by = '00000000-0000-0000-0000-00000000c1a1'
 where id = '00000000-0000-0000-0000-00000000c151';
select is((select created_by::text || '|' || updated_by::text from public.rental_simulations where id = '00000000-0000-0000-0000-00000000c151'),
  '00000000-0000-0000-0000-00000000c1a2|00000000-0000-0000-0000-00000000c1a1', 'Alteração preserva o autor e registra quem alterou');
select ok((select profit_month > 2403.57 from public.rental_simulation_results where id = '00000000-0000-0000-0000-00000000c151'),
  'Resultado recalculado com o novo aluguel');

-- Operador não vê nem altera simulações.
select pg_temp.login('00000000-0000-0000-0000-00000000c1a3');
select is((select count(*)::integer from public.rental_simulations), 0, 'Operador não vê simulações');
select is((select count(*)::integer from public.rental_simulation_results), 0, 'Operador não vê resultados');
select throws_ok($$ insert into public.rental_simulations (vehicle_model, model_year, app_category, fipe_value, purchase_price, weekly_rent)
                    values ('Onix', 2022, 'Uber X', 80000, 75000, 700) $$, '42501', null, 'Operador não cria simulação');
select throws_ok($$ select public.rental_simulation_preview('{}'::jsonb) $$, '42501', null, 'Operador não calcula prévia');
delete from public.rental_simulations where id = '00000000-0000-0000-0000-00000000c151';
select pg_temp.logout();
select is((select count(*)::integer from public.rental_simulations where id = '00000000-0000-0000-0000-00000000c151'), 1,
  'Operador não exclui simulação');

-- Exclusão pelo gerente e auditoria.
select pg_temp.login('00000000-0000-0000-0000-00000000c1a2');
delete from public.rental_simulations where id = '00000000-0000-0000-0000-00000000c151';
select pg_temp.logout();
select is((select count(*)::integer from public.rental_simulations where id = '00000000-0000-0000-0000-00000000c151'), 0,
  'Gerente exclui simulação');
select ok((select count(distinct action) = 3 from public.audit_logs
            where table_name = 'rental_simulations' and record_id = '00000000-0000-0000-0000-00000000c151'),
  'Criação, alteração e exclusão auditadas');

select * from finish();
rollback;
