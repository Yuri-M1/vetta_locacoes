-- Testes do dashboard (Fase 6): série mensal, resultado por veículo, distribuição das
-- despesas, filtros de veículo/motorista, consistência com o resumo e segurança.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(22);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000006a2', 'gerente6@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Painel"}'),
  ('00000000-0000-0000-0000-0000000006a3', 'operador6@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Painel"}');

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

insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date, status) values
  ('00000000-0000-0000-0000-0000000006d1', 'Motorista Painel Um',   '27182818205', '1990-01-01', '+5511900000061', '90000000061', 'B', private.today_br() + 365, 'ativo'),
  ('00000000-0000-0000-0000-0000000006d2', 'Motorista Painel Dois', '16180339805', '1990-01-01', '+5511900000062', '90000000062', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-0000000006e1', 'Fiat', 'Argo',  2024, 2024, 'Branco', 'DSH1A01', '27182818286', 'flex', 10000),
  ('00000000-0000-0000-0000-0000000006e2', 'Fiat', 'Mobi',  2024, 2024, 'Preto',  'DSH1A02', '31415926530', 'flex', 8000),
  ('00000000-0000-0000-0000-0000000006e3', 'Fiat', 'Cronos', 2024, 2024, 'Prata', 'DSH1A03', '16180339881', 'flex', 5000);

-- Locação 1 (motorista 1, Argo): semanal, 4 × 1.000 com vencimentos hoje-14, hoje-7, hoje e hoje+7; caução 2.000.
-- Locação 2 (motorista 2, Mobi): semanal, 2 × 500 com vencimentos hoje-7 e hoje.
select pg_temp.login('00000000-0000-0000-0000-0000000006a2');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount, deposit_amount) values
  ('00000000-0000-0000-0000-0000000006f1', '00000000-0000-0000-0000-0000000006d1', '00000000-0000-0000-0000-0000000006e1',
   private.today_br() - 21, private.today_br() + 6, private.today_br() - 14, 'semanal', 1000, 2000),
  ('00000000-0000-0000-0000-0000000006f2', '00000000-0000-0000-0000-0000000006d2', '00000000-0000-0000-0000-0000000006e2',
   private.today_br() - 14, private.today_br() - 1, private.today_br() - 7, 'semanal', 500, 0);
select public.rental_activate('00000000-0000-0000-0000-0000000006f1', 10000);
select public.rental_activate('00000000-0000-0000-0000-0000000006f2', 8000);

create or replace function pg_temp.rec(p_rental uuid, n int) returns uuid language sql as $$
  select id from public.receivables where rental_id = p_rental and kind = 'aluguel' and installment_number = n
$$;

-- Pagamentos: parcela 1 da locação 1 quitada; 200 da parcela 1 da locação 2. Caução recebida (não é receita).
select public.receivable_pay(pg_temp.rec('00000000-0000-0000-0000-0000000006f1', 1), private.today_br(), 1000, 'pix');
select public.receivable_pay(pg_temp.rec('00000000-0000-0000-0000-0000000006f2', 1), private.today_br(), 200, 'pix');
select public.deposit_register('00000000-0000-0000-0000-0000000006f1', 'recebimento', 2000, private.today_br(), 'pix', null);

-- Manutenções: troca de óleo (300) na locação 1; pneu (80) do Mobi sem locação.
insert into public.maintenance_records (vehicle_id, rental_id, category_id, kind, description, service_date, labor_amount, parts_amount) values
  ('00000000-0000-0000-0000-0000000006e1', '00000000-0000-0000-0000-0000000006f1',
   (select id from public.maintenance_categories where name = 'Troca de óleo'), 'preventiva', 'Óleo e filtro', private.today_br(), 100, 200),
  ('00000000-0000-0000-0000-0000000006e2', null,
   (select id from public.maintenance_categories where name = 'Pneus'), 'corretiva', 'Pneu furado', private.today_br(), 0, 80);

-- Despesas operacionais: seguro do Argo (1.200) e administração geral (100).
insert into public.expenses (category, vehicle_id, description, competence_date, amount) values
  ('seguro', '00000000-0000-0000-0000-0000000006e1', 'Seguro Argo', private.today_br(), 1200),
  ('administracao', null, 'Contabilidade', private.today_br(), 100);

-- -----------------------------------------------------------------------------
-- Segurança
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000006a3');
select throws_ok($$select * from public.finance_monthly(private.today_br() - 30, private.today_br())$$,
  '42501', null, 'operador não acessa a série mensal');
select throws_ok($$select * from public.finance_by_vehicle(private.today_br() - 30, private.today_br())$$,
  '42501', null, 'operador não acessa o resultado por veículo');
select throws_ok($$select * from public.expense_distribution(private.today_br() - 30, private.today_br())$$,
  '42501', null, 'operador não acessa a distribuição das despesas');
select pg_temp.logout();
set local role anon;
select throws_ok($$select * from public.finance_monthly(current_date - 30, current_date)$$,
  '42501', null, 'anon não executa a série mensal');
reset role;

-- -----------------------------------------------------------------------------
-- Série mensal
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000006a2');
create temp table r as select private.today_br() - 14 as f, private.today_br() + 7 as t;

select is(
  (select count(*)::int from public.finance_monthly((select f from r), (select t from r))),
  (select count(*)::int from generate_series(date_trunc('month', (select f from r)), date_trunc('month', (select t from r)), interval '1 month')),
  'um ponto por mês do período'
);
select is(
  (select min(month) from public.finance_monthly((select f from r), (select t from r))),
  date_trunc('month', (select f from r))::date,
  'meses identificados pelo primeiro dia'
);
select results_eq(
  $$select sum(revenue), sum(received), sum(maintenance), sum(expenses), sum(result_competence), sum(result_cash)
      from public.finance_monthly((select f from r), (select t from r))$$,
  $$select (j #>> '{competence,revenue}')::numeric, (j #>> '{cash,received}')::numeric, (j #>> '{competence,maintenance}')::numeric,
           (j #>> '{competence,expenses}')::numeric, (j #>> '{competence,result}')::numeric, (j #>> '{cash,result}')::numeric
      from (select public.finance_summary((select f from r), (select t from r)) as j) s$$,
  'os meses somam exatamente o resumo do período (sem dupla contagem)'
);
select results_eq(
  $$select sum(rent), sum(received), sum(maintenance), sum(expenses) from public.finance_monthly((select f from r), (select t from r))$$,
  $$values (5000.00::numeric, 1200.00::numeric, 380.00::numeric, 1300.00::numeric)$$,
  'receita contratada 5.000, recebido 1.200 (caução fora), manutenção 380, despesas 1.300'
);
select results_eq(
  $$select sum(due_to_date), sum(overdue) from public.finance_monthly((select f from r), (select t from r))$$,
  $$values (2500.00::numeric, 1300.00::numeric)$$,
  'inadimplência: 1.300 em atraso de 2.500 já vencidos'
);
select is(
  (select default_rate from public.finance_monthly(private.today_br() - 7, private.today_br() - 7)),
  86.67::numeric,
  'taxa do recorte (vencimentos de hoje-7): 1.300 / 1.500 = 86,67%'
);
select is(
  (select default_rate from public.finance_monthly(
     (date_trunc('month', private.today_br()) + interval '2 month')::date,
     (date_trunc('month', private.today_br()) + interval '3 month' - interval '1 day')::date)),
  null,
  'mês futuro não tem taxa de inadimplência'
);
select results_eq(
  $$select sum(rent), sum(maintenance), sum(expenses) from public.finance_monthly((select f from r), (select t from r), null, '00000000-0000-0000-0000-0000000006d2')$$,
  $$values (1000.00::numeric, 0::numeric, 0::numeric)$$,
  'filtro de motorista: só as locações dele, sem despesas operacionais'
);
select results_eq(
  $$select sum(rent), sum(maintenance), sum(expenses) from public.finance_monthly((select f from r), (select t from r), '00000000-0000-0000-0000-0000000006e1')$$,
  $$values (4000.00::numeric, 300.00::numeric, 1200.00::numeric)$$,
  'filtro de veículo: receita, manutenção e despesas do veículo'
);
select throws_ok($$select * from public.finance_monthly(private.today_br(), private.today_br() - 1)$$,
  '22023', null, 'período invertido é recusado');

-- -----------------------------------------------------------------------------
-- Resultado por veículo
-- -----------------------------------------------------------------------------
select results_eq(
  $$select revenue, maintenance, expenses, result_competence, margin from public.finance_by_vehicle((select f from r), (select t from r))
     where vehicle_id = '00000000-0000-0000-0000-0000000006e1'$$,
  $$values (4000.00::numeric, 300.00::numeric, 1200.00::numeric, 2500.00::numeric, 62.5::numeric)$$,
  'Argo: 4.000 − 300 − 1.200 = 2.500 (margem 62,5%)'
);
select is(
  (select margin from public.finance_by_vehicle((select f from r), (select t from r)) where vehicle_id = '00000000-0000-0000-0000-0000000006e3'),
  null,
  'veículo sem receita aparece na visão geral, sem margem'
);
select results_eq(
  $$select vehicle_id, expenses, result_competence, margin
      from public.finance_by_vehicle((select f from r), (select t from r), null, '00000000-0000-0000-0000-0000000006d1')$$,
  $$values ('00000000-0000-0000-0000-0000000006e1'::uuid, 0::numeric, 3700.00::numeric, 92.5::numeric)$$,
  'filtro de motorista: só o veículo dele, sem despesas operacionais'
);
select results_eq(
  $$select vehicle_id from public.finance_by_vehicle((select f from r), (select t from r), '00000000-0000-0000-0000-0000000006e2')$$,
  $$values ('00000000-0000-0000-0000-0000000006e2'::uuid)$$,
  'filtro de veículo'
);
select is(
  (select array_agg(vehicle_id order by ord) from (
     select vehicle_id, row_number() over () as ord from public.finance_by_vehicle((select f from r), (select t from r))
      where vehicle_id in ('00000000-0000-0000-0000-0000000006e1', '00000000-0000-0000-0000-0000000006e2', '00000000-0000-0000-0000-0000000006e3')) x),
  array['00000000-0000-0000-0000-0000000006e1', '00000000-0000-0000-0000-0000000006e2', '00000000-0000-0000-0000-0000000006e3']::uuid[],
  'ranking ordenado pelo resultado'
);

-- -----------------------------------------------------------------------------
-- Distribuição das despesas
-- -----------------------------------------------------------------------------
select results_eq(
  $$select source, category, total from public.expense_distribution((select f from r), (select t from r))
     where category in ('seguro', 'administracao', 'Troca de óleo', 'Pneus')$$,
  $$values ('operacional', 'seguro', 1200.00::numeric), ('manutencao', 'Troca de óleo', 300.00::numeric),
           ('operacional', 'administracao', 100.00::numeric), ('manutencao', 'Pneus', 80.00::numeric)$$,
  'despesas por categoria, da maior para a menor'
);
select is(
  (select sum(total) from public.expense_distribution((select f from r), (select t from r))),
  (select (j #>> '{competence,maintenance}')::numeric + (j #>> '{competence,expenses}')::numeric
     from (select public.finance_summary((select f from r), (select t from r)) as j) s),
  'distribuição soma manutenção + despesas do resumo'
);
select results_eq(
  $$select source, category, total from public.expense_distribution((select f from r), (select t from r), null, '00000000-0000-0000-0000-0000000006d1')$$,
  $$values ('manutencao', 'Troca de óleo', 300.00::numeric)$$,
  'filtro de motorista: só manutenções das locações dele'
);

select * from finish();
rollback;
