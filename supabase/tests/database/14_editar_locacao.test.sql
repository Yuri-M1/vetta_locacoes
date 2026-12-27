-- Edição de locação em andamento: parcelas pagas mantidas, em aberto refeitas, motivo e histórico.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(35);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000e0a1', 'admin14@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Edição"}'),
  ('00000000-0000-0000-0000-00000000e0a2', 'gerente14@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Edição"}'),
  ('00000000-0000-0000-0000-00000000e0a3', 'operador14@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Edição"}');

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
-- Início da locação principal: 14 dias atrás.
create or replace function pg_temp.s() returns date language sql as $$ select private.today_br() - 14 $$;
grant execute on function pg_temp.s() to authenticated;

insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date, status) values
  ('00000000-0000-0000-0000-00000000e0d1', 'Motorista Edição Um',   '52998224725', '1990-01-01', '+5511900000141', '90000000141', 'B', private.today_br() + 365, 'ativo'),
  ('00000000-0000-0000-0000-00000000e0d2', 'Motorista Edição Dois', '16180339805', '1990-01-01', '+5511900000142', '90000000142', 'B', private.today_br() + 365, 'ativo'),
  ('00000000-0000-0000-0000-00000000e0d3', 'Motorista Edição Três', '14142135651', '1990-01-01', '+5511900000143', '90000000143', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-00000000e0e1', 'Fiat', 'Argo',  2024, 2024, 'Branco', 'EDT4A01', '27182818286', 'flex', 10000),
  ('00000000-0000-0000-0000-00000000e0e2', 'Fiat', 'Mobi',  2024, 2024, 'Preto',  'EDT4A02', '31415926530', 'flex', 5000),
  ('00000000-0000-0000-0000-00000000e0e3', 'Fiat', 'Pulse', 2024, 2024, 'Cinza',  'EDT4A03', '14142135623', 'flex', 3000);

-- -----------------------------------------------------------------------------
-- Cronograma em torno do ciclo = cronograma do cadastro
-- -----------------------------------------------------------------------------
select results_eq(
  $$ select period_start, period_end, due_date, days, period_days from private.rental_schedule_around('2027-01-04', '2027-02-14', '2027-01-08', 'semanal') $$,
  $$ select period_start, period_end, due_date, days, period_days from private.rental_schedule('2027-01-04', '2027-02-14', '2027-01-08', 'semanal') $$,
  'Semanal com período proporcional: igual ao cronograma do cadastro');
select results_eq(
  $$ select period_start, period_end, due_date, days, period_days from private.rental_schedule_around('2027-01-31', '2027-07-15', '2027-01-31', 'mensal') $$,
  $$ select period_start, period_end, due_date, days, period_days from private.rental_schedule('2027-01-31', '2027-07-15', '2027-01-31', 'mensal') $$,
  'Mensal a partir do dia 31: igual ao cronograma do cadastro (sem deriva de fim de mês)');
select results_eq(
  $$ select period_start, days, period_days from private.rental_schedule_around('2027-01-04', '2027-01-31', '2027-01-20', 'semanal') $$,
  $$ values ('2027-01-04'::date, 2, 7), ('2027-01-06'::date, 7, 7), ('2027-01-13'::date, 7, 7), ('2027-01-20'::date, 7, 7), ('2027-01-27'::date, 5, 7) $$,
  'Ciclo de aditamento no meio: períodos inteiros contados para trás a partir dele');

-- -----------------------------------------------------------------------------
-- Locação semanal de 6 semanas, ativa, com a 1ª parcela paga
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000e0a2');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
values ('00000000-0000-0000-0000-00000000e0f1', '00000000-0000-0000-0000-00000000e0d1', '00000000-0000-0000-0000-00000000e0e1',
        pg_temp.s(), pg_temp.s() + 41, pg_temp.s() + 7, 'semanal', 1000);
select is(public.rental_activate('00000000-0000-0000-0000-00000000e0f1', 10000), 6, 'Locação ativada com 6 parcelas');
select lives_ok(format($$select public.receivable_pay(%L, private.today_br(), 1000, 'pix')$$,
  (select id from public.receivables where rental_id = '00000000-0000-0000-0000-00000000e0f1' and installment_number = 1)),
  'Recebimento da 1ª parcela');

-- Edição direta continua bloqueada: só pela função, com motivo.
select throws_ok($$ update public.rentals set rent_amount = 1200 where id = '00000000-0000-0000-0000-00000000e0f1' $$,
  'P0001', null, 'Alteração direta de valores da locação ativa continua bloqueada');

-- Operador não edita locação em andamento.
select pg_temp.login('00000000-0000-0000-0000-00000000e0a3');
select throws_ok($$ select public.rental_edit_preview('00000000-0000-0000-0000-00000000e0f1', '{"rent_amount":1200}') $$,
  '42501', null, 'Operador não edita locação em andamento');

select pg_temp.login('00000000-0000-0000-0000-00000000e0a2');

-- Prévia: aluguel 1.000 → 1.200.
select is((public.rental_edit_preview('00000000-0000-0000-0000-00000000e0f1', '{"rent_amount":1200}') ->> 'kept_paid')::integer, 1,
  'Prévia: 1 parcela paga mantida');
select is((public.rental_edit_preview('00000000-0000-0000-0000-00000000e0f1', '{"rent_amount":1200}') ->> 'created_total')::numeric, 6000::numeric,
  'Prévia: 5 parcelas novas de R$ 1.200');
select is(jsonb_array_length(public.rental_edit_preview('00000000-0000-0000-0000-00000000e0f1', '{"rent_amount":1200}') -> 'removed'), 5,
  'Prévia: 5 parcelas em aberto refeitas');
select is((select rent_amount from public.rentals where id = '00000000-0000-0000-0000-00000000e0f1'), 1000.00::numeric(14,2),
  'Prévia não grava');

-- Recusas.
select throws_ok($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f1', '{"rent_amount":1200}', '') $$,
  '22023', 'Informe o motivo da alteração.', 'Motivo obrigatório');
select throws_ok($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f1', '{"rent_amount":1000}', 'Sem mudança') $$,
  '22023', 'Nenhuma alteração informada.', 'Sem alteração é recusado');
select throws_ok($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f1', '{"vehicle_id":"00000000-0000-0000-0000-00000000e0e2"}', 'Troca') $$,
  'P0001', null, 'Veículo muda por "Trocar veículo"');
select throws_ok(format($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f1', '{"expected_end_date":"%s"}', 'Encurtar') $$, pg_temp.s() + 5),
  'P0001', null, 'Término antes do fim de parcela paga é recusado');
select throws_ok(format($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f1', '{"start_date":"%s","first_due_date":"%s"}', 'Mover início') $$,
  pg_temp.s() + 3, pg_temp.s() + 10), 'P0001', null, 'Início depois do começo de parcela paga é recusado');
select throws_ok($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f1', '{"driver_id":"00000000-0000-0000-0000-00000000e0d3"}', 'Troca de motorista') $$,
  'P0001', null, 'Troca de motorista com recebimento registrado é recusada');
select throws_ok($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f1', '{"discount_amount":5000}', 'Desconto') $$,
  '22023', null, 'Desconto maior que o valor cobrado é recusado');

-- Aplicação: novo aluguel, multa, juros e franquia.
select lives_ok($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f1',
  '{"rent_amount":1200,"late_fine_percent":2,"late_interest_percent":1,"km_limit":1500,"excess_km_fee":0.5,"payment_method":"boleto"}',
  'Renegociado com o motorista') $$, 'Gerente edita locação ativa');
select results_eq(
  $$ select installment_number, principal_amount, status::text from public.receivables
      where rental_id = '00000000-0000-0000-0000-00000000e0f1' order by installment_number $$,
  $$ values (1, 1000.00::numeric, 'pago'), (2, 1200.00::numeric, 'em_aberto'), (3, 1200.00::numeric, 'em_aberto'),
            (4, 1200.00::numeric, 'em_aberto'), (5, 1200.00::numeric, 'em_aberto'), (6, 1200.00::numeric, 'em_aberto') $$,
  'Parcela paga intacta; em aberto refeitas com o novo valor e a mesma numeração');
select results_eq(
  $$ select rent_amount, late_fine_percent, late_interest_percent, km_limit, payment_method::text
       from public.rentals where id = '00000000-0000-0000-0000-00000000e0f1' $$,
  $$ values (1200.00::numeric(14,2), 2.00::numeric(5,2), 1.00::numeric(5,2), 1500, 'boleto') $$,
  'Valores, multa, juros, franquia e forma de pagamento atualizados');
select ok((select description like 'Locação editada: aluguel R$ 1.000,00 → R$ 1.200,00;%Motivo: Renegociado com o motorista'
             from public.rental_events where rental_id = '00000000-0000-0000-0000-00000000e0f1' and kind = 'editada'),
  'Histórico registra o que mudou e o motivo');

-- Parcela renegociada à mão é mantida quando o período e os valores não mudam (só o término).
select lives_ok(format($$ select public.receivable_update(%L, private.today_br() + 30, 1100, 0, 0, null, 'Acordo') $$,
  (select id from public.receivables where rental_id = '00000000-0000-0000-0000-00000000e0f1' and installment_number = 4)),
  'Parcela 4 renegociada à mão');
select lives_ok(format($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f1', '{"expected_end_date":"%s"}', 'Prorrogação') $$,
  pg_temp.s() + 55), 'Término prorrogado em 2 semanas');
select results_eq(
  $$ select count(*)::integer, sum(principal_amount) from public.receivables
      where rental_id = '00000000-0000-0000-0000-00000000e0f1' and status <> 'cancelado' $$,
  $$ values (8, 9300.00::numeric) $$,
  'Prorrogação: 2 parcelas novas; a renegociada (R$ 1.100) é mantida');
select is((select due_date from public.receivables where rental_id = '00000000-0000-0000-0000-00000000e0f1' and installment_number = 4),
  private.today_br() + 30, 'Vencimento renegociado preservado');

-- Troca para mensal: os dias depois da parcela paga viram período proporcional.
select lives_ok(format($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f1',
  '{"billing_period":"mensal","rent_amount":4000,"first_due_date":"%s"}', 'Passa a ser mensal') $$,
  (pg_temp.s() + interval '1 month')::date), 'Periodicidade semanal → mensal');
select results_eq(
  $$ select period_start - pg_temp.s(), period_end, days, period_days from public.receivables
      where rental_id = '00000000-0000-0000-0000-00000000e0f1' and status <> 'cancelado' and installment_number > 1
      order by period_start limit 1 $$,
  $$ values (7, (pg_temp.s() + interval '1 month')::date - 1, ((pg_temp.s() + interval '1 month')::date - 1) - (pg_temp.s() + 7) + 1,
             (pg_temp.s() + interval '1 month')::date - pg_temp.s()) $$,
  'Primeiro período mensal começa depois da parcela paga, proporcional');
select is((select count(*)::integer from public.receivables
            where rental_id = '00000000-0000-0000-0000-00000000e0f1' and status <> 'cancelado' and period_start < pg_temp.s() + 7),
  1, 'Só a parcela paga cobre a primeira semana');

-- -----------------------------------------------------------------------------
-- Locação sem recebimentos: troca de motorista e início antecipado
-- -----------------------------------------------------------------------------
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
values ('00000000-0000-0000-0000-00000000e0f2', '00000000-0000-0000-0000-00000000e0d2', '00000000-0000-0000-0000-00000000e0e2',
        private.today_br() - 2, private.today_br() + 25, private.today_br() + 5, 'semanal', 700);
select is(public.rental_activate('00000000-0000-0000-0000-00000000e0f2', 5000), 4, 'Segunda locação ativada (4 semanas)');
select lives_ok(format($$ select public.rental_edit('00000000-0000-0000-0000-00000000e0f2',
  '{"driver_id":"00000000-0000-0000-0000-00000000e0d3","start_date":"%s","first_due_date":"%s"}', 'Motorista e data corrigidos') $$,
  private.today_br() - 4, private.today_br() + 3),
  'Troca de motorista e início antecipado');
select is((select count(*)::integer from public.receivables
            where rental_id = '00000000-0000-0000-0000-00000000e0f2' and status <> 'cancelado' and driver_id <> '00000000-0000-0000-0000-00000000e0d3'),
  0, 'Parcelas passam para o novo motorista');
select is((select start_date from public.rental_vehicles where rental_id = '00000000-0000-0000-0000-00000000e0f2'), private.today_br() - 4,
  'Período do veículo acompanha o novo início');
select is((select min(period_start) from public.receivables where rental_id = '00000000-0000-0000-0000-00000000e0f2'),
  private.today_br() - 4, 'Parcelas cobrem desde o novo início');

-- Locação antes da ativação não usa esta edição.
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
values ('00000000-0000-0000-0000-00000000e0f3', '00000000-0000-0000-0000-00000000e0d2', '00000000-0000-0000-0000-00000000e0e3',
        private.today_br(), private.today_br() + 30, private.today_br() + 7, 'semanal', 500);
select throws_ok($$ select public.rental_edit_preview('00000000-0000-0000-0000-00000000e0f3', '{}') $$,
  'P0001', null, 'Pré-cadastro: edição do cadastro, não esta');

select * from finish();
rollback;
