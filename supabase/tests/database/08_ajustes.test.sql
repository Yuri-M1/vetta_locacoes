-- Testes dos ajustes pós-implantação: locador pessoa física, parcelas editáveis e
-- excluíveis, despesas recorrentes, manutenções previstas e previsão de resultado.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(58);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000008a1', 'admin8@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Ajustes"}'),
  ('00000000-0000-0000-0000-0000000008a2', 'gerente8@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Ajustes"}'),
  ('00000000-0000-0000-0000-0000000008a3', 'operador8@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Ajustes"}');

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
  ('00000000-0000-0000-0000-0000000008d1', 'Motorista Ajustes', '52998224725', '1990-01-01', '+5511900000081', '90000000081', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-0000000008e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'AJU8A01', '27182818286', 'flex', 10000),
  ('00000000-0000-0000-0000-0000000008e2', 'Fiat', 'Mobi', 2024, 2024, 'Preto',  'AJU8A02', '31415926530', 'flex', 8000);

-- Locação semanal: 4 semanas cheias + 2 dias (5ª parcela proporcional 2/7).
select pg_temp.login('00000000-0000-0000-0000-0000000008a1');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
values ('00000000-0000-0000-0000-0000000008f1', '00000000-0000-0000-0000-0000000008d1', '00000000-0000-0000-0000-0000000008e1',
        private.today_br() - 14, private.today_br() + 15, private.today_br() - 7, 'semanal', 1000);
select is(public.rental_activate('00000000-0000-0000-0000-0000000008f1', 10000), 5, 'locação ativada com 5 parcelas');

create or replace function pg_temp.rec(n int) returns uuid language sql as $$
  select id from public.receivables where rental_id = '00000000-0000-0000-0000-0000000008f1' and kind = 'aluguel' and installment_number = n
$$;

-- -----------------------------------------------------------------------------
-- Locador pessoa física
-- -----------------------------------------------------------------------------
select pg_temp.logout();
select throws_ok($$update public.company_settings set person_type = 'pf', cpf = '12345678900' where id = 1$$,
  '23514', null, 'CPF do locador é validado');
select lives_ok($$update public.company_settings set person_type = 'pf', cpf = '52998224725', marital_status = 'casado' where id = 1$$,
  'locador pessoa física com CPF válido');
select throws_ok($$update public.company_settings set person_type = 'mei' where id = 1$$, '23514', null, 'tipo de pessoa limitado a pf/pj');
select ok(not exists (select 1 from public.contract_templates where is_current and clauses::text like '%{{locador.cnpj}}%'),
  'modelos vigentes servem para locador PF ou PJ (sem exigir CNPJ)');

-- -----------------------------------------------------------------------------
-- Valor-base proporcional exato
-- -----------------------------------------------------------------------------
select is(round(private.prorata_base(333.33, 2, 7) * 2 / 7, 2), 333.33, 'valor-base gera o valor proporcional exato');
select is(private.prorata_base(700, 7, 7), 700.00, 'período cheio: valor-base é o próprio valor');
select is(private.prorata_base(0, 2, 7), 0::numeric, 'valor zero');

-- -----------------------------------------------------------------------------
-- Edição de parcelas
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000008a3');
select throws_ok(format($$select public.receivable_update(%L, private.today_br(), 900, 0, 0, null, 'negociado')$$, pg_temp.rec(2)),
  '42501', null, 'operador não edita parcela');
select throws_ok(format($$select public.receivable_delete(%L, 'negociado')$$, pg_temp.rec(2)),
  '42501', null, 'operador não exclui parcela');

select pg_temp.login('00000000-0000-0000-0000-0000000008a2');
select throws_ok(format($$select public.receivable_update(%L, private.today_br(), 900, 0, 0, null, '')$$, pg_temp.rec(2)),
  '22023', null, 'edição exige motivo');
select throws_ok(format($$select public.receivable_update(%L, private.today_br(), 100, 0, 200, null, 'teste')$$, pg_temp.rec(2)),
  '22023', null, 'desconto não passa do aluguel + taxas');
select throws_ok(format($$select public.receivable_update(%L, private.today_br(), 0, 0, 0, null, 'teste')$$, pg_temp.rec(2)),
  '22023', null, 'parcela de valor zero é recusada (use a exclusão)');
select throws_ok(format($$select public.receivable_update(%L, due_date, 1000, 0, 0, null, 'teste') from public.receivables where id = %L$$, pg_temp.rec(2), pg_temp.rec(2)),
  '22023', 'Nenhuma alteração informada.', 'edição sem mudança é recusada');

select lives_ok(format($$select public.receivable_update(%L, private.today_br() - 4, 900, 50, 100, 'Renegociada com o motorista', 'Troca de data combinada')$$, pg_temp.rec(2)),
  'gerente edita vencimento, valores e descrição');
select results_eq(format($$select due_date, principal_amount, fee_amount, discount_amount, original_amount, description from public.receivables where id = %L$$, pg_temp.rec(2)),
  $$values (private.today_br() - 4, 900.00::numeric(14,2), 50.00::numeric(14,2), 100.00::numeric(14,2), 850.00::numeric(14,2), 'Renegociada com o motorista'::text)$$,
  'parcela editada com os novos valores');
select ok(exists (select 1 from public.rental_events where rental_id = '00000000-0000-0000-0000-0000000008f1' and kind = 'parcela_editada'
                    and description like 'Parcela 2 editada:%vencimento%aluguel R$ 1.000,00 → R$ 900,00%Motivo: Troca de data combinada'),
  'edição registrada no histórico da locação com o motivo');

select lives_ok(format($$select public.receivable_update(%L, due_date, 333.33, 0, 0, null, 'valor fechado') from public.receivables where id = %L$$, pg_temp.rec(5), pg_temp.rec(5)),
  'edita a parcela proporcional');
select is((select original_amount from public.receivables where id = pg_temp.rec(5)), 333.33::numeric(14,2), 'parcela proporcional fica com o valor exato informado');

-- Recebido maior que o novo valor: recusado
select lives_ok(format($$select public.receivable_pay(%L, private.today_br(), 600, 'pix')$$, pg_temp.rec(1)), 'recebimento parcial da parcela 1');
select throws_ok(format($$select public.receivable_update(%L, due_date, 500, 0, 0, null, 'teste') from public.receivables where id = %L$$, pg_temp.rec(1), pg_temp.rec(1)),
  '23514', null, 'novo valor não pode ficar abaixo do já recebido');
select lives_ok(format($$select public.receivable_update(%L, due_date, 600, 0, 0, null, 'acordo de quitação') from public.receivables where id = %L$$, pg_temp.rec(1), pg_temp.rec(1)),
  'reduzir para o valor já recebido');
select is((select status::text from public.receivables where id = pg_temp.rec(1)), 'pago', 'parcela quitada pela redução do valor');

-- -----------------------------------------------------------------------------
-- Exclusão de parcelas
-- -----------------------------------------------------------------------------
select throws_ok(format($$select public.receivable_delete(%L, 'teste')$$, pg_temp.rec(1)),
  'P0001', null, 'parcela com recebimento ativo não é excluída');
select is(public.receivable_delete(pg_temp.rec(3), 'Semana de férias acordada'), 'excluida', 'parcela sem histórico é apagada');
select ok(not exists (select 1 from public.receivables where rental_id = '00000000-0000-0000-0000-0000000008f1' and installment_number = 3 and kind = 'aluguel'),
  'parcela 3 não existe mais');
select pg_temp.logout();
select ok(exists (select 1 from public.audit_logs where table_name = 'receivables' and action = 'DELETE' and old_data ->> 'installment_number' = '3'
                    and old_data ->> 'rental_id' = '00000000-0000-0000-0000-0000000008f1'),
  'exclusão guardada na auditoria');
select ok(exists (select 1 from public.rental_events where rental_id = '00000000-0000-0000-0000-0000000008f1' and kind = 'parcela_excluida'
                    and description like 'Parcela 3%excluída. Motivo: Semana de férias acordada'),
  'exclusão registrada no histórico da locação');

select pg_temp.login('00000000-0000-0000-0000-0000000008a1');
select lives_ok(format($$select public.payment_reverse(id, 'lançado errado') from public.payments where receivable_id = %L$$, pg_temp.rec(1)),
  'estorna o recebimento da parcela 1');
select is(public.receivable_delete(pg_temp.rec(1), 'Cobrança indevida'), 'cancelada', 'parcela com recibo estornado é cancelada (histórico preservado)');
select is((select canceled_reason from public.receivables where id = pg_temp.rec(1)), 'Excluída: Cobrança indevida', 'motivo da exclusão na parcela cancelada');
select throws_ok(format($$select public.receivable_update(%L, private.today_br(), 900, 0, 0, null, 'teste')$$, pg_temp.rec(1)),
  'P0001', null, 'parcela cancelada não é editada');

select is((public.finance_summary(private.today_br() - 30, private.today_br() + 30, null, null, '00000000-0000-0000-0000-0000000008f1') #>> '{competence,rent}')::numeric,
  850 + 1000 + 333.33, 'resumo financeiro reflete edições e exclusões');

-- -----------------------------------------------------------------------------
-- Despesas recorrentes
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000008a3');
select throws_ok($$select public.expense_recurrence_save(null, 'rastreador', null, 'Rastreador', 80, 'mensal', private.today_br(), null, null, null, null)$$,
  '42501', null, 'operador não cria despesa recorrente');

select pg_temp.login('00000000-0000-0000-0000-0000000008a2');
create temp table rec_ids (k text primary key, id uuid);
insert into rec_ids values ('seguro', public.expense_recurrence_save(null, 'seguro', '00000000-0000-0000-0000-0000000008e1',
  'Seguro do Argo', 250, 'mensal', private.today_br(), null, 'boleto', 'Seguradora X', null));
select is((select count(*)::int from public.expenses where recurrence_id = (select id from rec_ids where k = 'seguro')), 13,
  'recorrência mensal gera 13 lançamentos (hoje + 12 meses)');
select ok((select bool_and(status = 'pendente' and vehicle_id = '00000000-0000-0000-0000-0000000008e1' and amount = 250 and due_date = competence_date)
             from public.expenses where recurrence_id = (select id from rec_ids where k = 'seguro')),
  'lançamentos pendentes, do veículo, com o valor e o vencimento na data');

insert into rec_ids values ('rastreador', public.expense_recurrence_save(null, 'rastreador', '00000000-0000-0000-0000-0000000008e1',
  'Locação do rastreador', 30, 'semanal', private.today_br() - 7, private.today_br() + 20, null, null, null));
select is((select array_agg(competence_date - private.today_br() order by competence_date) from public.expenses
            where recurrence_id = (select id from rec_ids where k = 'rastreador')), array[-7, 0, 7, 14],
  'recorrência semanal com término gera as datas certas');

select throws_ok($$select public.expense_recurrence_save(null, 'seguro', null, 'Seguro antigo', 100, 'mensal', private.today_br() - 120, null, null, null, null)$$,
  '22023', null, 'início muito antigo é recusado');
select throws_ok(format($$select public.expense_recurrence_save(%L, 'seguro', null, 'Seguro do Argo', 250, 'semanal', private.today_br(), null, null, null, null)$$,
  (select id from rec_ids where k = 'seguro')), 'P0001', null, 'periodicidade não muda');

select lives_ok(format($$select public.expense_recurrence_save(%L, 'seguro', '00000000-0000-0000-0000-0000000008e1', 'Seguro do Argo (renovado)', 270, 'mensal', private.today_br(), null, 'boleto', 'Seguradora X', null)$$,
  (select id from rec_ids where k = 'seguro')), 'altera valor da recorrência');
select is((select count(*)::int from public.expenses where recurrence_id = (select id from rec_ids where k = 'seguro') and amount = 270
             and description = 'Seguro do Argo (renovado)'), 13, 'lançamentos futuros pendentes acompanham a alteração');

select is(public.expense_recurrence_end((select id from rec_ids where k = 'seguro'), private.today_br() + 40), 11,
  'encerrar cancela os lançamentos posteriores');
select is((select count(*)::int from public.expenses where recurrence_id = (select id from rec_ids where k = 'seguro') and status <> 'cancelado'), 2,
  'restam os lançamentos até o término');
select pg_temp.logout();
select is(private.expense_recurrence_fill((select id from rec_ids where k = 'seguro')), 0, 'geração é idempotente');
select lives_ok($$select private.expense_recurrences_fill_all()$$, 'renovação geral do horizonte');

-- -----------------------------------------------------------------------------
-- Manutenções previstas
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000008a3');
create temp table plan_ids (k text primary key, id uuid);
grant all on plan_ids to authenticated;
grant all on rec_ids to authenticated;
with x as (
  insert into public.planned_maintenances (vehicle_id, category_id, kind, description, planned_date, estimated_amount)
  values ('00000000-0000-0000-0000-0000000008e1', (select id from public.maintenance_categories where name = 'Troca de óleo'), 'preventiva',
          'Troca de óleo programada', private.today_br() + 20, 300)
  returning id)
insert into plan_ids select 'oleo', id from x;
select is((select status::text from public.planned_maintenances where id = (select id from plan_ids where k = 'oleo')), 'prevista',
  'operador agenda manutenção futura');
select is((select planned_date from public.maintenance_alerts('00000000-0000-0000-0000-0000000008e1') a
            join public.maintenance_categories c on c.id = a.category_id where c.name = 'Troca de óleo'), private.today_br() + 20,
  'alerta preventivo mostra a data prevista');
select throws_ok(format($$update public.planned_maintenances set status = 'cancelada', cancel_reason = 'não precisa' where id = %L$$,
  (select id from plan_ids where k = 'oleo')), '42501', null, 'operador não cancela previsão');
select throws_ok(format($$update public.planned_maintenances set status = 'realizada' where id = %L$$,
  (select id from plan_ids where k = 'oleo')), 'P0001', null, 'previsão não é marcada como realizada à mão');
select throws_ok(format($$insert into public.maintenance_records (vehicle_id, category_id, kind, description, service_date, labor_amount, planned_maintenance_id)
  values ('00000000-0000-0000-0000-0000000008e2', (select id from public.maintenance_categories where name = 'Troca de óleo'), 'preventiva', 'Óleo', private.today_br(), 280, %L)$$,
  (select id from plan_ids where k = 'oleo')), '23514', null, 'manutenção de outro veículo não realiza a previsão');

create temp table maint_ids (id uuid);
grant all on maint_ids to authenticated;
with x as (
  insert into public.maintenance_records (vehicle_id, category_id, kind, description, service_date, labor_amount, payment_status, planned_maintenance_id)
  values ('00000000-0000-0000-0000-0000000008e1', (select id from public.maintenance_categories where name = 'Troca de óleo'), 'preventiva',
          'Troca de óleo feita', private.today_br(), 280, 'pendente', (select id from plan_ids where k = 'oleo'))
  returning id)
insert into maint_ids select id from x;
select results_eq(format($$select status::text, realized_at is not null from public.planned_maintenances where id = %L$$, (select id from plan_ids where k = 'oleo')),
  $$values ('realizada'::text, true)$$, 'registrar a manutenção vinculada realiza a previsão');
select throws_ok(format($$update public.planned_maintenances set estimated_amount = 1 where id = %L$$, (select id from plan_ids where k = 'oleo')),
  'P0001', null, 'previsão realizada não muda');

select pg_temp.login('00000000-0000-0000-0000-0000000008a1');
update public.maintenance_records set payment_status = 'cancelado', cancel_reason = 'lançada errado' where id = (select id from maint_ids);
select is((select status::text from public.planned_maintenances where id = (select id from plan_ids where k = 'oleo')), 'prevista',
  'cancelar a manutenção reabre a previsão');

-- -----------------------------------------------------------------------------
-- Previsão de resultado
-- -----------------------------------------------------------------------------
update public.planned_maintenances set planned_date = private.today_br() - 3 where id = (select id from plan_ids where k = 'oleo');
select is((public.finance_summary(date_trunc('month', private.today_br())::date, (date_trunc('month', private.today_br()) + interval '1 month - 1 day')::date,
            '00000000-0000-0000-0000-0000000008e1') #>> '{competence,maintenance}')::numeric, 0::numeric,
  'manutenção prevista não é despesa realizada');
select results_eq($$select maintenance_planned, result_projected = result - maintenance_planned
                      from public.finance_forecast(date_trunc('month', private.today_br())::date,
                                                   (date_trunc('month', private.today_br()) + interval '1 month - 1 day')::date,
                                                   '00000000-0000-0000-0000-0000000008e1')$$,
  $$values (300.00::numeric, true)$$, 'previsão do mês inclui a manutenção prevista atrasada e desconta do resultado');
select ok((select bool_and(expenses >= 0) and count(*) = 4 from public.finance_forecast(private.today_br(), (private.today_br() + interval '3 months')::date)),
  'previsão mês a mês');

select pg_temp.login('00000000-0000-0000-0000-0000000008a3');
select throws_ok($$select * from public.finance_forecast(private.today_br(), private.today_br() + 30)$$, '42501', null, 'operador não vê a previsão');
select is_empty($$select * from public.expense_recurrences$$, 'operador não lê recorrências');

select pg_temp.logout();
select * from finish();
rollback;
