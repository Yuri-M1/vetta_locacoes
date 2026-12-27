-- Despesa recorrente: alteração do primeiro lançamento depois de criada.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(16);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000ca2', 'gerente12@teste.local', '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Gerente Recorrência"}');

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

-- Calendário (função pura)
select ok(private.recurrence_on_schedule('2027-01-31', 'mensal', '2027-02-28'), 'mensal: 31/01 → último dia de fevereiro');
select ok(private.recurrence_on_schedule('2027-01-31', 'mensal', '2027-03-31'), 'mensal: volta ao dia 31 em março');
select ok(not private.recurrence_on_schedule('2027-01-31', 'mensal', '2027-03-28'), 'mensal: 28/03 não é data do calendário');
select ok(not private.recurrence_on_schedule('2027-01-10', 'semanal', '2027-01-03'), 'data antes do início não é do calendário');

select pg_temp.login('00000000-0000-0000-0000-000000000ca2');
create temp table r12 (id uuid);
grant all on r12 to authenticated;
insert into r12 values (public.expense_recurrence_save(null, 'rastreador', null, 'Rastreador semanal', 40, 'semanal',
  private.today_br(), private.today_br() + 28, null, null, null));

create or replace function pg_temp.active_days() returns int[] language sql as $$
  select array_agg(competence_date - private.today_br() order by competence_date)
    from public.expenses where recurrence_id = (select id from r12) and status <> 'cancelado'
$$;
create or replace function pg_temp.save(p_start date) returns uuid language sql as $$
  select public.expense_recurrence_save((select id from r12), 'rastreador', null, 'Rastreador semanal', 40, 'semanal',
    p_start, private.today_br() + 28, null, null, null)
$$;

select is(pg_temp.active_days(), array[0, 7, 14, 21, 28], 'lançamentos iniciais');

select lives_ok($$select pg_temp.save(private.today_br() + 3)$$, 'altera o primeiro lançamento');
select is(pg_temp.active_days(), array[3, 10, 17, 24], 'lançamentos refeitos a partir da nova data');
select is((select start_date - private.today_br() from public.expense_recurrences where id = (select id from r12)), 3, 'início gravado');
select is((select count(*)::int from public.expenses where recurrence_id is null and status = 'cancelado'
             and cancel_reason like 'Primeiro lançamento da despesa recorrente nº % alterado de %'), 5,
  'antigos a pagar ficam cancelados, com motivo, fora da recorrência');

select lives_ok($$select pg_temp.save(private.today_br())$$, 'volta ao início antigo');
select is(pg_temp.active_days(), array[0, 7, 14, 21, 28], 'sem buracos ao voltar à data antiga');

-- Lançamento pago
update public.expenses set status = 'pago', paid_on = private.today_br()
 where recurrence_id = (select id from r12) and competence_date = private.today_br();
select throws_ok($$select pg_temp.save(private.today_br() - 4)$$, 'P0001', null,
  'recusa novo calendário que cobraria em dobro um período pago');
select lives_ok($$select pg_temp.save(private.today_br() - 7)$$, 'aceita início no mesmo dia da semana do pago');
select ok((select status = 'pago' from public.expenses where recurrence_id = (select id from r12) and competence_date = private.today_br()),
  'lançamento pago não muda');

select throws_ok($$select pg_temp.save(private.today_br() - 120)$$, '22023', null, 'início muito antigo continua recusado');
select throws_ok($$select public.expense_recurrence_save((select id from r12), 'rastreador', null, 'Rastreador semanal', 40, 'mensal',
  private.today_br() - 7, private.today_br() + 28, null, null, null)$$, 'P0001', null, 'periodicidade continua fixa');

select pg_temp.logout();
select * from finish();
rollback;
