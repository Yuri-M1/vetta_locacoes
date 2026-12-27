-- Testes dos ajustes de 21/12/2026 (2ª rodada): pagamento após o uso e fluxo
-- previsto × realizado por semana ou mês.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(15);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000009a1', 'admin9@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Fluxo"}'),
  ('00000000-0000-0000-0000-0000000009a3', 'operador9@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Fluxo"}');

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
-- Segunda-feira da semana atual: as semanas do fluxo vão de segunda a domingo.
create or replace function pg_temp.m() returns date language sql as $$
  select date_trunc('week', private.today_br()::timestamp)::date
$$;
grant execute on function pg_temp.m() to authenticated;

insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date, status) values
  ('00000000-0000-0000-0000-0000000009d1', 'Motorista Fluxo', '52998224725', '1990-01-01', '+5511900000091', '90000000091', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-0000000009e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'FLX9A01', '27182818286', 'flex', 10000);

-- Locação semanal de 4 semanas começando na segunda de duas semanas atrás:
-- vencimentos (dia seguinte ao fim de cada semana) em m-7, m, m+7 e m+14.
select pg_temp.login('00000000-0000-0000-0000-0000000009a1');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
values ('00000000-0000-0000-0000-0000000009f1', '00000000-0000-0000-0000-0000000009d1', '00000000-0000-0000-0000-0000000009e1',
        pg_temp.m() - 14, pg_temp.m() + 13, pg_temp.m() - 7, 'semanal', 1000);
select is(public.rental_activate('00000000-0000-0000-0000-0000000009f1', 10000), 4, 'locação ativada com 4 parcelas');
select is(
  (select string_agg((due_date - pg_temp.m())::text, ',' order by installment_number) from public.receivables
    where rental_id = '00000000-0000-0000-0000-0000000009f1'),
  '-7,0,7,14', 'vencimentos no dia seguinte ao fim de cada semana'
);
select is(
  (select string_agg(due_date - (period_start + 7) || '', ',') from public.receivables
    where rental_id = '00000000-0000-0000-0000-0000000009f1'),
  '0,0,0,0', 'nenhuma parcela vence antes de a semana ser usada'
);

-- Realizado: 1ª parcela recebida hoje; manutenção paga na semana passada; despesa paga hoje.
select lives_ok(format($$select public.receivable_pay(%L, private.today_br(), 1000, 'pix')$$,
  (select id from public.receivables where rental_id = '00000000-0000-0000-0000-0000000009f1' and installment_number = 1)),
  'recebimento da 1ª parcela');
insert into public.maintenance_records (vehicle_id, category_id, kind, description, service_date, labor_amount, payment_status, paid_on)
values ('00000000-0000-0000-0000-0000000009e1', (select id from public.maintenance_categories where name = 'Troca de óleo'), 'preventiva',
        'Troca de óleo', pg_temp.m() - 6, 80, 'pago', pg_temp.m() - 6);
insert into public.expenses (category, vehicle_id, description, competence_date, amount, status, paid_on, payment_method)
values ('rastreador', '00000000-0000-0000-0000-0000000009e1', 'Rastreador', pg_temp.m(), 150, 'pago', private.today_br(), 'pix');
-- Previsto para a próxima semana: seguro pendente e manutenção prevista.
insert into public.expenses (category, vehicle_id, description, competence_date, amount)
values ('seguro', '00000000-0000-0000-0000-0000000009e1', 'Seguro', pg_temp.m() + 8, 200);
insert into public.planned_maintenances (vehicle_id, category_id, kind, description, planned_date, estimated_amount)
values ('00000000-0000-0000-0000-0000000009e1', (select id from public.maintenance_categories where name = 'Troca de óleo'), 'preventiva',
        'Revisão programada', pg_temp.m() + 9, 300);

-- Semanas: passada (L), atual (C), próxima (N).
select results_eq(
  $$select period_start - pg_temp.m(), period_end - pg_temp.m(), revenue_expected, expense_expected, result_expected,
           received, expense_paid, result_realized
      from public.finance_periods(pg_temp.m() - 7, pg_temp.m() + 13, 'semana', '00000000-0000-0000-0000-0000000009e1')$$,
  $$values (-7, -1, 1000.00, 80.00, 920.00, 0.00, 80.00, -80.00),
           (0, 6, 1000.00, 150.00, 850.00, 1000.00, 150.00, 850.00),
           (7, 13, 1000.00, 500.00, 500.00, 0.00, 0.00, 0.00)$$,
  'semanal: receita prevista × despesa prevista e recebido × pago'
);
select is(
  (select min(period_start) from public.finance_periods(pg_temp.m() - 5, pg_temp.m() + 13, 'semana', null)),
  pg_temp.m() - 5, 'semana parcial no início do intervalo começa na data pedida'
);
select results_eq(
  $$select sum(revenue_expected), sum(expense_expected), sum(received), sum(expense_paid), min(period_start) - pg_temp.m(), max(period_end) - pg_temp.m()
      from public.finance_periods(pg_temp.m() - 14, pg_temp.m() + 13, 'mes', '00000000-0000-0000-0000-0000000009e1')$$,
  $$values (3000.00, 730.00, 1000.00, 230.00, -14, 13)$$,
  'mensal: mesmos totais, meses cortados no intervalo pedido'
);
select ok(
  (select bool_and(period_start = date_trunc('month', period_start::timestamp)::date or period_start = pg_temp.m() - 14)
     from public.finance_periods(pg_temp.m() - 14, pg_temp.m() + 13, 'mes', null)),
  'mensal: cada linha começa no 1º dia do mês (exceto a primeira, cortada)'
);
select throws_ok($$select * from public.finance_periods(private.today_br(), private.today_br() + 7, 'dia', null)$$,
  '22023', null, 'agrupamento inválido é recusado');
select throws_ok($$select * from public.finance_periods(private.today_br(), private.today_br() + 2000, 'mes', null)$$,
  '22023', null, 'intervalo acima de 3 anos é recusado');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000009a3');
select throws_ok($$select * from public.finance_periods(private.today_br(), private.today_br() + 7, 'semana', null)$$,
  '42501', null, 'operador não vê o fluxo financeiro');
select pg_temp.logout();

select ok(not has_function_privilege('anon', 'public.finance_periods(date, date, text, uuid)', 'execute'),
  'anônimo não executa o fluxo financeiro');

select ok(
  not exists (
    select 1 from public.contract_templates t, jsonb_array_elements(t.clauses) c
     where t.published_at is null and c ->> 'title' = 'Da periodicidade e dos vencimentos'
       and c ->> 'text' not like '%ao final de cada período de uso%'),
  'rascunhos do modelo de contrato informam o pagamento após o uso'
);

update public.company_settings set logo_path = 'logo/00000000-0000-0000-0000-000000000009.png' where id = 1;
set local role anon;
select is(public.brand_logo_path('00000000-0000-4000-a000-000000000001'), 'logo/00000000-0000-0000-0000-000000000009.png', 'anônimo lê só o caminho da logomarca (e-mails)');
select throws_ok($$select legal_name from public.company_settings$$, '42501', null, 'anônimo continua sem acesso aos dados da empresa');
reset role;

select * from finish();
rollback;
