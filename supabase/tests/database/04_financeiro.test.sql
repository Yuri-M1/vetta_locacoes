-- Testes do financeiro e da manutenção (Fase 4): recebimentos, ajustes, estornos, juros/multa,
-- caução, manutenção, despesas, resumos e segurança.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(62);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000004a1', 'admin4@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Financeiro"}'),
  ('00000000-0000-0000-0000-0000000004a2', 'gerente4@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Financeiro"}'),
  ('00000000-0000-0000-0000-0000000004a3', 'operador4@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Financeiro"}');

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
  ('00000000-0000-0000-0000-0000000004d1', 'Motorista Financeiro', '27182818205', '1990-01-01', '+5511900000041', '90000000041', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-0000000004e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'FIN1A01', '27182818286', 'flex', 10000),
  ('00000000-0000-0000-0000-0000000004e2', 'Fiat', 'Mobi', 2024, 2024, 'Preto',  'FIN1A02', '31415926530', 'flex', 8000);

-- Locação semanal de 4 semanas (vencimentos: hoje-14, hoje-7, hoje, hoje+7), multa 2%, juros 1% a.m., caução 2.000
select pg_temp.login('00000000-0000-0000-0000-0000000004a1');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period,
                            rent_amount, deposit_amount, late_fine_percent, late_interest_percent)
values ('00000000-0000-0000-0000-0000000004f1', '00000000-0000-0000-0000-0000000004d1', '00000000-0000-0000-0000-0000000004e1',
        private.today_br() - 21, private.today_br() + 6, private.today_br() - 14, 'semanal', 1000, 2000, 2, 1);
select is(public.rental_activate('00000000-0000-0000-0000-0000000004f1', 10000), 4, 'locação ativada com 4 parcelas');

create or replace function pg_temp.rec(n int) returns uuid language sql as $$
  select id from public.receivables where rental_id = '00000000-0000-0000-0000-0000000004f1' and kind = 'aluguel' and installment_number = n
$$;

select throws_ok($$update public.rentals set late_fine_percent = 5 where id = '00000000-0000-0000-0000-0000000004f1'$$,
  'P0001', null, 'juros/multa contratados não mudam após a ativação');

-- -----------------------------------------------------------------------------
-- Segurança
-- -----------------------------------------------------------------------------
select pg_temp.logout();
set local role anon;
select throws_ok('select * from public.payments', '42501', null, 'anon não lê recebimentos');
select throws_ok('select * from public.expenses', '42501', null, 'anon não lê despesas');
reset role;

select pg_temp.login('00000000-0000-0000-0000-0000000004a3');
select throws_ok(format($$select public.receivable_pay(%L, private.today_br(), 100, 'pix')$$, pg_temp.rec(1)),
  '42501', null, 'operador não registra recebimento');
select throws_ok($$select public.finance_summary(private.today_br() - 30, private.today_br())$$,
  '42501', null, 'operador não acessa o resumo financeiro');

-- -----------------------------------------------------------------------------
-- Juros, multa e recebimentos
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000004a2');
select is(
  public.receivable_late_charges(pg_temp.rec(1), private.today_br()) - 'balance' - 'contracted' - 'grace_days',
  jsonb_build_object('days_late', 14, 'fine', 20.00, 'interest', 4.67, 'fine_percent', 2.00, 'interest_percent', 1.00),
  'sugestão de multa (2%) e juros (1% a.m. pro rata) para 14 dias de atraso'
);
select is((public.receivable_late_charges(pg_temp.rec(4), private.today_br()) ->> 'fine')::numeric, 0::numeric,
  'parcela a vencer não tem multa');

-- Tolerância de Configurações > Empresa: até N dias de atraso não há multa nem juros.
select pg_temp.logout();
update public.company_settings set grace_days = 20 where id = 1;
select pg_temp.login('00000000-0000-0000-0000-0000000004a2');
select is(
  public.receivable_late_charges(pg_temp.rec(1), private.today_br()) - 'balance' - 'contracted' - 'fine_percent' - 'interest_percent',
  jsonb_build_object('days_late', 14, 'grace_days', 20, 'fine', 0, 'interest', 0),
  'dentro da tolerância (14 de 20 dias) não há multa nem juros'
);
select pg_temp.logout();
update public.company_settings set grace_days = 10 where id = 1;
select pg_temp.login('00000000-0000-0000-0000-0000000004a2');
select is((public.receivable_late_charges(pg_temp.rec(1), private.today_br()) ->> 'interest')::numeric, 4.67::numeric,
  'passada a tolerância, juros contam desde o vencimento');
select pg_temp.logout();
update public.company_settings set grace_days = 0 where id = 1;
select pg_temp.login('00000000-0000-0000-0000-0000000004a2');

select lives_ok(format($$select public.receivable_pay(%L, private.today_br(), 500, 'pix', 'E2E123', null, 20, 4.67)$$, pg_temp.rec(1)),
  'pagamento parcial com multa e juros');
select results_eq(
  format($$select status::text, amount_paid, surcharge_amount, updated_amount, balance_amount from public.receivables where id = %L$$, pg_temp.rec(1)),
  $$values ('parcialmente_pago', 500.00::numeric, 24.67::numeric, 1024.67::numeric, 524.67::numeric)$$,
  'parcela fica parcialmente paga com saldo atualizado'
);
select is((public.receivable_late_charges(pg_temp.rec(1), private.today_br()) ->> 'fine')::numeric, 0::numeric,
  'multa já registrada não é sugerida de novo');
select throws_ok(format($$select public.receivable_pay(%L, private.today_br(), 600, 'pix')$$, pg_temp.rec(1)),
  '23514', null, 'pagamento acima do saldo é recusado');
select is((select count(*)::int from public.payments where receivable_id = pg_temp.rec(1)), 1, 'pagamento recusado não fica gravado');
select throws_ok(format($$select public.receivable_pay(%L, private.today_br() + 1, 10, 'pix')$$, pg_temp.rec(1)),
  '22023', null, 'data de pagamento futura é recusada');
select lives_ok(format($$select public.receivable_pay(%L, private.today_br(), 524.67, 'dinheiro')$$, pg_temp.rec(1)),
  'pagamento do saldo');
select results_eq(
  format($$select status::text, paid_at, balance_amount from public.receivables where id = %L$$, pg_temp.rec(1)),
  $$values ('pago', private.today_br(), 0.00::numeric)$$,
  'parcela quitada com data de quitação'
);
select throws_ok(format($$select public.receivable_pay(%L, private.today_br(), 1, 'pix')$$, pg_temp.rec(1)),
  'P0001', null, 'parcela quitada não recebe novo pagamento');
select ok(
  (select max(receipt_number) > min(receipt_number) from public.payments where receivable_id = pg_temp.rec(1)),
  'recibos numerados em sequência'
);

-- Pagamento antecipado (parcela a vencer)
select lives_ok(format($$select public.receivable_pay(%L, private.today_br(), 1000, 'transferencia')$$, pg_temp.rec(4)),
  'pagamento antecipado');
select is((select status::text from public.receivables where id = pg_temp.rec(4)), 'pago', 'parcela futura quitada antecipadamente');

-- Desconto concedido
select throws_ok(format($$select public.receivable_adjust(%L, 'desconto', 100, '')$$, pg_temp.rec(2)),
  '22023', null, 'desconto exige motivo');
select lives_ok(format($$select public.receivable_adjust(%L, 'desconto', 100, 'Acordo de pagamento')$$, pg_temp.rec(2)),
  'desconto registrado');
select lives_ok(format($$select public.receivable_pay(%L, private.today_br(), 900, 'pix')$$, pg_temp.rec(2)),
  'pagamento com desconto');
select is((select status::text from public.receivables where id = pg_temp.rec(2)), 'pago', 'desconto + pagamento quitam a parcela');
select lives_ok(
  format($$select public.adjustment_reverse((select id from public.receivable_adjustments where receivable_id = %L), 'Desconto lançado por engano')$$, pg_temp.rec(2)),
  'estorno do desconto');
select results_eq(
  format($$select status::text, balance_amount from public.receivables where id = %L$$, pg_temp.rec(2)),
  $$values ('parcialmente_pago', 100.00::numeric)$$,
  'estorno do desconto reabre o saldo'
);

-- Estornos de pagamento (com os ajustes registrados junto)
select lives_ok(
  format($$select public.payment_reverse((select id from public.payments where receivable_id = %L order by receipt_number limit 1), 'Pix devolvido pelo banco')$$, pg_temp.rec(1)),
  'estorno do primeiro pagamento');
select results_eq(
  format($$select status::text, amount_paid, surcharge_amount, balance_amount from public.receivables where id = %L$$, pg_temp.rec(1)),
  $$values ('parcialmente_pago', 524.67::numeric, 0.00::numeric, 475.33::numeric)$$,
  'estorno desfaz o pagamento e a multa/juros registrados com ele'
);
select throws_ok(
  format($$select public.payment_reverse((select id from public.payments where receivable_id = %L order by receipt_number limit 1), 'De novo')$$, pg_temp.rec(1)),
  'P0001', null, 'pagamento não é estornado duas vezes');
select throws_ok($$select public.payment_reverse((select id from public.payments limit 1), '')$$,
  '22023', null, 'estorno exige motivo');
select is(
  (select array_agg(distinct kind::text order by kind::text) from public.rental_events
    where rental_id = '00000000-0000-0000-0000-0000000004f1' and kind in ('pagamento', 'estorno', 'ajuste')),
  array['ajuste', 'estorno', 'pagamento'], 'recebimentos, ajustes e estornos no histórico da locação'
);
select throws_ok(format($$insert into public.payments (receivable_id, rental_id, driver_id, vehicle_id, paid_on, amount, method)
  select id, rental_id, driver_id, vehicle_id, private.today_br(), 1, 'pix' from public.receivables where id = %L$$, pg_temp.rec(3)),
  '42501', null, 'pagamento não é gravado direto na tabela');
select throws_ok(format($$update public.receivables set amount_paid = 1000 where id = %L$$, pg_temp.rec(3)),
  '42501', null, 'parcela não é alterada direto na tabela');
select throws_ok($$select public.rental_cancel('00000000-0000-0000-0000-0000000004f1', 'Teste')$$,
  'P0001', null, 'locação com pagamentos não é cancelada');

select pg_temp.login('00000000-0000-0000-0000-0000000004a3');
select is((select count(*)::int from public.payments), 0, 'operador não vê recebimentos');
select is((select status::text from public.receivables where id = pg_temp.rec(4)), 'pago', 'operador vê a situação da parcela');

-- -----------------------------------------------------------------------------
-- Caução
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000004a1');
select lives_ok($$select public.deposit_register('00000000-0000-0000-0000-0000000004f1', 'recebimento', 1500, private.today_br(), 'pix')$$,
  'recebimento parcial da caução');
select throws_ok($$select public.deposit_register('00000000-0000-0000-0000-0000000004f1', 'recebimento', 600, private.today_br(), 'pix')$$,
  '23514', null, 'recebimento acima da caução contratada é recusado');
select throws_ok($$select public.deposit_register('00000000-0000-0000-0000-0000000004f1', 'desconto', 300, private.today_br())$$,
  '22023', null, 'desconto da caução exige justificativa');
select lives_ok($$select public.deposit_register('00000000-0000-0000-0000-0000000004f1', 'desconto', 300, private.today_br(), null, 'Avaria no para-choque')$$,
  'desconto da caução com justificativa');
select throws_ok($$select public.deposit_register('00000000-0000-0000-0000-0000000004f1', 'devolucao', 1300, private.today_br(), 'pix')$$,
  '23514', null, 'devolução acima do saldo é recusada');
select results_eq(
  $$select contracted, received, discounted, refunded, balance from public.rental_deposits where rental_id = '00000000-0000-0000-0000-0000000004f1'$$,
  $$values (2000.00::numeric, 1500.00::numeric, 300.00::numeric, 0.00::numeric, 1200.00::numeric)$$,
  'saldo da caução'
);
select throws_ok($$select public.deposit_reverse(
    (select id from public.deposit_movements where kind = 'recebimento' and rental_id = '00000000-0000-0000-0000-0000000004f1'), 'Teste')$$,
  '23514', null, 'recebimento da caução com desconto dependente não é estornado');

-- -----------------------------------------------------------------------------
-- Manutenção
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000004a3');
select lives_ok($$
  insert into public.maintenance_records (id, vehicle_id, rental_id, category_id, kind, description, service_date, odometer_km, labor_amount, parts_amount)
  values ('00000000-0000-0000-0000-0000000004b1', '00000000-0000-0000-0000-0000000004e1', '00000000-0000-0000-0000-0000000004f1',
          (select id from public.maintenance_categories where name = 'Troca de óleo'), 'preventiva', 'Óleo 5W30 e filtro',
          private.today_br(), 12000, 100, 200)
$$, 'operador registra manutenção');
select results_eq(
  $$select m.total_amount, v.odometer_km from public.maintenance_records m join public.vehicles v on v.id = m.vehicle_id
     where m.id = '00000000-0000-0000-0000-0000000004b1'$$,
  $$values (300.00::numeric, 12000)$$,
  'total calculado e quilometragem do veículo atualizada'
);
select throws_ok($$
  insert into public.maintenance_records (vehicle_id, category_id, kind, description, service_date)
  values ('00000000-0000-0000-0000-0000000004e1', (select id from public.maintenance_categories where name = 'Pneus'), 'corretiva', 'Futuro', private.today_br() + 1)
$$, '23514', null, 'manutenção com data futura é recusada');
select throws_ok($$
  insert into public.maintenance_records (vehicle_id, rental_id, category_id, kind, description, service_date)
  values ('00000000-0000-0000-0000-0000000004e2', '00000000-0000-0000-0000-0000000004f1', (select id from public.maintenance_categories where name = 'Pneus'), 'corretiva', 'Pneu', private.today_br())
$$, '23514', null, 'locação vinculada precisa ter usado o veículo');
insert into public.maintenance_records (id, vehicle_id, category_id, kind, description, service_date, parts_amount)
values ('00000000-0000-0000-0000-0000000004b2', '00000000-0000-0000-0000-0000000004e2',
        (select id from public.maintenance_categories where name = 'Pneus'), 'corretiva', 'Pneu furado', private.today_br(), 80);
select throws_ok($$update public.maintenance_records set payment_status = 'cancelado', cancel_reason = 'Duplicada' where id = '00000000-0000-0000-0000-0000000004b2'$$,
  '42501', null, 'operador não cancela manutenção');
select throws_ok($$delete from public.maintenance_records where id = '00000000-0000-0000-0000-0000000004b2'$$,
  '42501', null, 'manutenção não é apagada');

select pg_temp.login('00000000-0000-0000-0000-0000000004a2');
select lives_ok($$update public.maintenance_records set payment_status = 'cancelado', cancel_reason = 'Lançada em duplicidade' where id = '00000000-0000-0000-0000-0000000004b2'$$,
  'gerente cancela manutenção com motivo');
select throws_ok($$update public.maintenance_records set description = 'Outra' where id = '00000000-0000-0000-0000-0000000004b2'$$,
  'P0001', null, 'manutenção cancelada fica congelada');
select results_eq(
  $$select category_name, state from public.maintenance_alerts('00000000-0000-0000-0000-0000000004e1') where category_name in ('Troca de óleo', 'Filtros') order by category_name$$,
  $$values ('Filtros'::text, 'sem_registro'::text), ('Troca de óleo', 'ok')$$,
  'alertas preventivos por categoria'
);

-- -----------------------------------------------------------------------------
-- Despesas operacionais
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000004a3');
select throws_ok($$insert into public.expenses (category, description, competence_date, amount) values ('seguro', 'Seguro frota', private.today_br(), 1200)$$,
  '42501', null, 'operador não lança despesas operacionais');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('financial-documents', 'expenses/x/comprovante/a.pdf')$$,
  '42501', null, 'operador não envia comprovantes financeiros');
select pg_temp.login('00000000-0000-0000-0000-0000000004a2');
select throws_ok($$insert into public.expenses (category, description, competence_date, amount, status) values ('seguro', 'Seguro frota', private.today_br(), 1200, 'pago')$$,
  '23514', null, 'despesa paga exige data de pagamento');
insert into public.expenses (category, description, competence_date, amount, status, paid_on, payment_method)
values ('seguro', 'Seguro da frota (geral)', private.today_br(), 1200, 'pago', private.today_br(), 'boleto');
select lives_ok($$insert into storage.objects (bucket_id, name)
  select 'financial-documents', 'expenses/' || id || '/comprovante/b.pdf' from public.expenses where description = 'Seguro da frota (geral)'$$,
  'gerente envia comprovantes financeiros da despesa');

-- -----------------------------------------------------------------------------
-- Resumos (competência × caixa)
-- -----------------------------------------------------------------------------
select is(
  (public.finance_summary(private.today_br() - 30, private.today_br() + 30) -> 'competence')
    - 'maintenance_preventive'::text - 'maintenance_corrective'::text,
  jsonb_build_object('rent', 4000.00, 'km_excess', 0, 'surcharges', 0, 'discounts', 0, 'revenue', 4000.00,
                     'maintenance', 300.00, 'expenses', 1200.00, 'rental_result', 3700.00, 'result', 2500.00),
  'competência: aluguéis devidos - manutenção - despesas (cauções fora)'
);
select is(
  public.finance_summary(private.today_br() - 30, private.today_br() + 30) -> 'cash',
  jsonb_build_object('received', 2424.67, 'maintenance_paid', 0, 'expenses_paid', 1200.00, 'result', 1224.67),
  'caixa: recebido (sem estornos) - pagamentos'
);
select is(
  (public.finance_summary(private.today_br() - 30, private.today_br() + 30) -> 'receivables') - 'default_rate',
  jsonb_build_object('open', 1575.33, 'overdue', 575.33, 'overdue_count', 2, 'due_to_date', 2000.00),
  'contas a receber e inadimplência'
);
select results_eq(
  $$select revenue, maintenance, result_competence from public.finance_by_vehicle(private.today_br() - 30, private.today_br() + 30)
     where vehicle_id = '00000000-0000-0000-0000-0000000004e1'$$,
  $$values (4000.00::numeric, 300.00::numeric, 3700.00::numeric)$$,
  'resultado por veículo (despesa geral não entra no veículo)'
);

select pg_temp.logout();
select * from finish();
rollback;
