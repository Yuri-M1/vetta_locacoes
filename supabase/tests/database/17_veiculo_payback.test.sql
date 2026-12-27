-- Payback do veículo: aquisição − aluguel recebido, quanto falta e previsão.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(14);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000017a1', 'admin17@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Payback"}'),
  ('00000000-0000-0000-0000-0000000017a3', 'operador17@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Payback"}');

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'email', 'x@teste.local')::text, true);
end $$;
create or replace function pg_temp.m() returns date language sql as $$
  select date_trunc('week', private.today_br()::timestamp)::date
$$;
grant execute on function pg_temp.m() to authenticated;

insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date, status) values
  ('00000000-0000-0000-0000-0000000017d1', 'Motorista Payback', '52998224725', '1990-01-01', '+5511900000171', '90000000171', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km, acquisition_value, acquisition_date) values
  ('00000000-0000-0000-0000-0000000017e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'PBK7A01', '27182818286', 'flex', 10000, 10500, private.today_br() - 61),
  ('00000000-0000-0000-0000-0000000017e2', 'Honda', 'CG 160', 2024, 2024, 'Preta', 'PBK7A02', '31415926530', 'gasolina', 1000, 5000, null),
  ('00000000-0000-0000-0000-0000000017e3', 'VW', 'Gol', 2020, 2020, 'Prata', 'PBK7A03', '16180339881', 'flex', 50000, null, null);

select pg_temp.login('00000000-0000-0000-0000-0000000017a1');
-- Semanal de R$ 1.000: 4 parcelas vencendo em −7, 0, +7 e +14 dias da segunda-feira atual.
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
values ('00000000-0000-0000-0000-0000000017f1', '00000000-0000-0000-0000-0000000017d1', '00000000-0000-0000-0000-0000000017e1',
        pg_temp.m() - 14, pg_temp.m() + 13, pg_temp.m() - 7, 'semanal', 1000);
select is(public.rental_activate('00000000-0000-0000-0000-0000000017f1', 10000), 4, 'locação ativa com 4 parcelas');

-- Sem recebimentos: falta tudo; as 4 parcelas (R$ 4.000) não bastam, o resto segue o ritmo do aluguel.
--   Ritmo = 1.000 ÷ 7 × 30,4167 = 4.345,24/mês; resto 6.500 ⇒ ⌈6.500 ÷ 4.345,24 × 30,4167⌉ = 46 dias após a última parcela.
select is((select p ->> 'status' || '|' || (p ->> 'received') || '|' || (p ->> 'remaining') || '|' || (p ->> 'open_scheduled')
             from public.vehicle_payback('00000000-0000-0000-0000-0000000017e1') p),
  'em_andamento|0|10500.00|4000.00', 'sem recebimentos: falta o valor de aquisição inteiro');
select is((select (p ->> 'monthly_pace') || '|' || (p ->> 'method') || '|' || ((p ->> 'forecast_date')::date - pg_temp.m())
             from public.vehicle_payback('00000000-0000-0000-0000-0000000017e1') p),
  '4345.24|parcelas_e_aluguel|60', 'previsão: parcelas em aberto + ritmo mensal do aluguel ativo');
select is((select (p ->> 'months_since_acquisition')::numeric from public.vehicle_payback('00000000-0000-0000-0000-0000000017e1') p),
  2.0, 'meses desde a aquisição');

-- Recebe a 1ª parcela.
select lives_ok(format($$select public.receivable_pay(%L, private.today_br(), 1000, 'pix')$$,
  (select id from public.receivables where rental_id = '00000000-0000-0000-0000-0000000017f1' and installment_number = 1)),
  'recebimento da 1ª parcela');
select is((select (p ->> 'received') || '|' || (p ->> 'remaining') || '|' || (p ->> 'progress_pct') || '|' || (p ->> 'open_scheduled')
             from public.vehicle_payback('00000000-0000-0000-0000-0000000017e1') p),
  '1000.00|9500.00|9.52|3000.00', 'recebido abate do valor de aquisição');

-- Aquisição menor: as parcelas em aberto bastam (falta 1.500 ⇒ 2ª e 3ª parcelas; a 3ª vence em +7).
update public.vehicles set acquisition_value = 2500 where id = '00000000-0000-0000-0000-0000000017e1';
select is((select (p ->> 'method') || '|' || ((p ->> 'forecast_date')::date - pg_temp.m()) || '|' || coalesce(p ->> 'monthly_pace', '∅')
             from public.vehicle_payback('00000000-0000-0000-0000-0000000017e1') p),
  'parcelas|7|∅', 'previsão só pelas parcelas em aberto, na data de vencimento');

-- Alcançado: aquisição já coberta pelo recebido.
update public.vehicles set acquisition_value = 800 where id = '00000000-0000-0000-0000-0000000017e1';
select is((select (p ->> 'status') || '|' || (p ->> 'remaining') || '|' || (p ->> 'reached_on') || '|' || (p ->> 'progress_pct')
             from public.vehicle_payback('00000000-0000-0000-0000-0000000017e1') p),
  'alcancado|0|' || private.today_br() || '|125.00', 'payback alcançado na data do recebimento que cobriu a aquisição');

-- Estorno desfaz o payback.
select lives_ok(format($$select public.payment_reverse(%L, 'Lançado por engano')$$,
  (select id from public.payments where rental_id = '00000000-0000-0000-0000-0000000017f1' limit 1)), 'estorno do recebimento');
select is((select (p ->> 'status') || '|' || (p ->> 'received') from public.vehicle_payback('00000000-0000-0000-0000-0000000017e1') p),
  'em_andamento|0', 'recebimento estornado não conta');

-- Sem locação nem recebimentos: sem previsão. Sem valor de aquisição: avisa.
select is((select (p ->> 'method') || '|' || coalesce(p ->> 'forecast_date', '∅') from public.vehicle_payback('00000000-0000-0000-0000-0000000017e2') p),
  'sem_previsao|∅', 'veículo parado e sem recebimentos não tem previsão');
select is((select p ->> 'status' from public.vehicle_payback('00000000-0000-0000-0000-0000000017e3') p),
  'sem_valor', 'sem valor de aquisição não há cálculo');

-- Permissões.
select pg_temp.login('00000000-0000-0000-0000-0000000017a3');
select throws_ok($$ select public.vehicle_payback('00000000-0000-0000-0000-0000000017e1') $$, '42501', null, 'operador não vê o payback');
set local role anon;
select throws_ok($$ select public.vehicle_payback('00000000-0000-0000-0000-0000000017e1') $$, '42501', null, 'anônimo não chama a função');

select * from finish();
rollback;
