-- Testes da operação (Fase 3): disponibilidade, cronograma, ativação, troca, renovação,
-- aditamento, encerramento, cancelamento e segurança.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(46);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'admin3@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Locações"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'gerente3@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Locações"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'operador3@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Locações"}'),
  ('00000000-0000-0000-0000-0000000000c4', 'inativo3@teste.local',  '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Inativo Locações"}');
update public.profiles set active = false where id = '00000000-0000-0000-0000-0000000000c4';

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

-- Dados do cenário (como postgres)
insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date, status) values
  ('00000000-0000-0000-0000-0000000000d1', 'Motorista Um', '27182818205', '1990-01-01', '+5511900000001', '90000000001', 'B', private.today_br() + 365, 'ativo'),
  ('00000000-0000-0000-0000-0000000000d2', 'Motorista Dois', '31415926590', '1990-01-01', '+5511900000002', '90000000002', 'B', private.today_br() + 365, 'ativo'),
  ('00000000-0000-0000-0000-0000000000d3', 'Motorista Tres', '16180339805', '1990-01-01', '+5511900000003', '90000000003', 'B', private.today_br() + 365, 'em_analise');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-0000000000e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'LOC1A01', '27182818286', 'flex', 10000),
  ('00000000-0000-0000-0000-0000000000e2', 'Fiat', 'Argo', 2024, 2024, 'Preto',  'LOC1A02', '31415926530', 'flex', 10000),
  ('00000000-0000-0000-0000-0000000000e3', 'Fiat', 'Mobi', 2024, 2024, 'Cinza',  'LOC1A03', '16180339881', 'flex', 10000),
  ('00000000-0000-0000-0000-0000000000e4', 'VW', 'Polo', 2024, 2024, 'Prata',    'LOC1A04', '57721566492', 'flex', 5000),
  ('00000000-0000-0000-0000-0000000000e5', 'VW', 'Gol',  2023, 2023, 'Branco',   'LOC1A05', '14142135623', 'flex', 5000);

-- -----------------------------------------------------------------------------
-- Segurança básica
-- -----------------------------------------------------------------------------
set local role anon;
select throws_ok('select * from public.rentals', '42501', null, 'anon não lê locações');
select throws_ok('select * from public.receivables', '42501', null, 'anon não lê títulos');
reset role;

-- -----------------------------------------------------------------------------
-- Operador: cadastro e disponibilidade
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');

-- R1: semanal, 8 semanas completas, início há 14 dias, franquia de 500 km/semana
select lives_ok($$
  insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period,
                              rent_amount, fee_amount, km_limit, excess_km_fee)
  values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
          private.today_br() - 14, private.today_br() - 14 + 55, private.today_br() - 7, 'semanal', 1000, 50, 500, 0.5)
$$, 'operador cadastra locação (pré-cadastro)');

select is(
  (select kind::text from public.rental_events where rental_id = '00000000-0000-0000-0000-0000000000f1'),
  'criada', 'evento de criação registrado'
);
select throws_ok($$
  insert into public.rentals (driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount, status)
  values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000e2', private.today_br(), private.today_br() + 30,
          private.today_br() + 7, 'semanal', 1000, 'ativa')
$$, 'P0001', null, 'locação não nasce ativa');
select throws_ok($$
  insert into public.rentals (driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
  values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000e1', private.today_br(), private.today_br() + 30,
          private.today_br() + 7, 'semanal', 1000)
$$, '23505', null, 'veículo com locação em aberto não aceita outra');
select throws_ok($$
  insert into public.rentals (driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
  values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e2', private.today_br(), private.today_br() + 30,
          private.today_br() + 7, 'semanal', 1000)
$$, '23505', null, 'motorista com locação em aberto não recebe outra');
select throws_ok($$
  insert into public.rentals (driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount, allow_concurrent)
  values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e2', private.today_br(), private.today_br() + 30,
          private.today_br() + 7, 'semanal', 1000, true)
$$, '42501', null, 'só o administrador autoriza locação simultânea');
select throws_ok($$
  insert into public.rentals (driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
  values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000e2', private.today_br(), private.today_br() + 30,
          private.today_br() + 8, 'semanal', 1000)
$$, '23514', null, 'primeiro vencimento depois do fim do primeiro período é recusado');
select throws_ok($$
  insert into public.rentals (driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
  values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000e2', private.today_br(), private.today_br() + 30,
          private.today_br(), 'semanal', 1000)
$$, '23514', null, 'primeiro vencimento no próprio início (pagamento antecipado) é recusado');
select is(private.billing_anchor('2027-01-31', '2027-02-28', 'mensal'), '2027-01-31'::date,
  'mensal: vencimento no fim do 1º período (ajustado ao fim do mês) não gera proporcional');
select is(private.billing_anchor('2027-01-04', '2027-01-08', 'semanal'), '2027-01-08'::date,
  'vencimento antes do fim do 1º período inicia o ciclo nele (proporcional antes)');

select is(
  (select count(*)::int || ':' || sum(total_amount)::text
     from public.rental_schedule_preview(private.today_br() - 14, private.today_br() - 14 + 55, private.today_br() - 7, 'semanal', 1000, 50, 0)),
  '8:8400.00', 'prévia: 8 semanas de R$ 1.050,00'
);

-- R3: motorista em análise não pode ser ativado
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
values ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000e3',
        private.today_br(), private.today_br() + 30, private.today_br() + 7, 'semanal', 900);
select throws_ok($$select public.rental_activate('00000000-0000-0000-0000-0000000000f3', 10000)$$,
  'P0001', null, 'motorista em análise não tem locação ativada');

-- Ativação
select throws_ok($$select public.rental_activate('00000000-0000-0000-0000-0000000000f1', 9000)$$,
  '22023', null, 'km de entrega menor que a cadastrada é recusada');
select is(public.rental_activate('00000000-0000-0000-0000-0000000000f1', 10050), 8, 'ativação gera 8 parcelas');
select is(
  (select status::text || ':' || odometer_km from public.vehicles where id = '00000000-0000-0000-0000-0000000000e1'),
  'locado:10050', 'veículo fica locado e com a km de entrega'
);
select is(
  (select sum(original_amount)::text from public.receivables where rental_id = '00000000-0000-0000-0000-0000000000f1'),
  '8400.00', 'títulos somam o valor contratado'
);
select is(
  (select min(due_date) from public.receivables where rental_id = '00000000-0000-0000-0000-0000000000f1'),
  private.today_br() - 7, 'primeira parcela vence 7 dias após o início (pagamento após o uso)'
);
select ok(
  (select bool_and(due_date = period_end + 1) from public.receivables where rental_id = '00000000-0000-0000-0000-0000000000f1'),
  'cada parcela vence no dia seguinte ao fim do seu período'
);

-- Proteções após a ativação
select throws_ok($$update public.rentals set rent_amount = 1 where id = '00000000-0000-0000-0000-0000000000f1'$$,
  'P0001', null, 'valor não muda por edição direta após ativar');
select throws_ok($$update public.rentals set status = 'encerrada' where id = '00000000-0000-0000-0000-0000000000f1'$$,
  'P0001', null, 'situação só muda pelas ações da locação');
select throws_ok($$
  insert into public.receivables (rental_id, driver_id, vehicle_id, installment_number, days, period_days, due_date, base_amount)
  values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1', 99, 1, 1, current_date, 1)
$$, '42501', null, 'ninguém grava títulos diretamente');
select throws_ok($$select public.rental_amend('00000000-0000-0000-0000-0000000000f1', private.today_br(), 'semanal', 900, 0, 0, 'x')$$,
  '42501', null, 'operador não faz aditamento');
select throws_ok($$select public.rental_cancel('00000000-0000-0000-0000-0000000000f1', 'teste')$$,
  '42501', null, 'operador não cancela locação em andamento');
select throws_ok($$update public.vehicles set status = 'disponivel' where id = '00000000-0000-0000-0000-0000000000e1'$$,
  'P0001', null, 'veículo locado não muda de situação manualmente');

-- Troca de veículo
select lives_ok($$select public.rental_change_vehicle('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e2',
  private.today_br() - 7, 10500, 10000, 'em_manutencao', 'Revisão')$$, 'troca de veículo');
select is(
  (select string_agg(status::text || ':' || odometer_km, ',' order by plate) from public.vehicles
    where id in ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2')),
  'em_manutencao:10500,locado:10000', 'antigo vai para manutenção, novo fica locado'
);

-- Encerramento: km rodados = 450 + 1000; franquia = floor(500 × (2 + 1/7)) = 1071 → 379 km × R$ 0,50
select is(
  (public.rental_close_preview('00000000-0000-0000-0000-0000000000f1', private.today_br(), 11000) ->> 'excess_amount'),
  '189.50', 'prévia do encerramento calcula km excedente'
);
select lives_ok($$select public.rental_close('00000000-0000-0000-0000-0000000000f1', private.today_br(), 11000, 'disponivel', 'Devolução normal')$$,
  'operador encerra locação');
select is(
  (select count(*)::int from public.receivables where rental_id = '00000000-0000-0000-0000-0000000000f1' and status = 'cancelado'),
  5, 'parcelas após o encerramento são canceladas'
);
select is(
  (select days || ':' || original_amount from public.receivables
    where rental_id = '00000000-0000-0000-0000-0000000000f1' and kind = 'aluguel' and installment_number = 3),
  '1:150.00', 'parcela do encerramento recalculada pro rata (1 dia)'
);
select is(
  (select due_date from public.receivables
    where rental_id = '00000000-0000-0000-0000-0000000000f1' and kind = 'aluguel' and installment_number = 3),
  private.today_br() + 1, 'parcela cortada no encerramento vence no dia seguinte à devolução'
);
select is(
  (select original_amount::text from public.receivables where rental_id = '00000000-0000-0000-0000-0000000000f1' and kind = 'km_excedente'),
  '189.50', 'título de km excedente gerado'
);
select is(
  (select status::text || ':' || odometer_km from public.vehicles where id = '00000000-0000-0000-0000-0000000000e2'),
  'disponivel:11000', 'veículo devolvido disponível com a km final'
);
select throws_ok($$update public.rentals set notes = 'x' where id = '00000000-0000-0000-0000-0000000000f1'$$,
  'P0001', null, 'locação encerrada fica congelada');

-- Cancelamento antes do início
select lives_ok($$select public.rental_cancel('00000000-0000-0000-0000-0000000000f3', 'Desistência')$$, 'operador cancela pré-cadastro');
select pg_temp.logout();

-- -----------------------------------------------------------------------------
-- Gerente: mensal com proporcionais, renovação e aditamento sem lacunas
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000e4',
        private.today_br() - 40, private.today_br() - 40 + 100, private.today_br() - 30, 'mensal', 4000);
select public.rental_activate('00000000-0000-0000-0000-0000000000f2', 5000);
select is(
  (select due_date || ':' || days from public.receivables where rental_id = '00000000-0000-0000-0000-0000000000f2' and installment_number = 1),
  (private.today_br() - 30) || ':10', 'mensal: proporcional inicial vence no primeiro vencimento informado'
);

create or replace function pg_temp.coverage(p uuid) returns text language sql as $$
  select (select sum(days) from public.receivables where rental_id = p and kind = 'aluguel' and status <> 'cancelado')
         || '=' || (select expected_end_date - start_date + 1 from public.rentals where id = p)
$$;
select ok(split_part(pg_temp.coverage('00000000-0000-0000-0000-0000000000f2'), '=', 1)
        = split_part(pg_temp.coverage('00000000-0000-0000-0000-0000000000f2'), '=', 2),
  'mensal: parcelas cobrem exatamente o período (proporcionais no início e no fim)');

select lives_ok($$select public.rental_renew('00000000-0000-0000-0000-0000000000f2', private.today_br() - 40 + 160, 'Renovação')$$,
  'gerente renova');
select ok(split_part(pg_temp.coverage('00000000-0000-0000-0000-0000000000f2'), '=', 1)
        = split_part(pg_temp.coverage('00000000-0000-0000-0000-0000000000f2'), '=', 2),
  'renovação mantém cobertura sem lacunas nem sobreposição');

select lives_ok($$select public.rental_amend('00000000-0000-0000-0000-0000000000f2',
  (select min(period_start) from public.receivables where rental_id = '00000000-0000-0000-0000-0000000000f2'
     and status = 'em_aberto' and period_start > private.today_br()),
  'semanal', 1100, 0, 0, 'Passa a semanal')$$, 'gerente faz aditamento para semanal');
select ok(split_part(pg_temp.coverage('00000000-0000-0000-0000-0000000000f2'), '=', 1)
        = split_part(pg_temp.coverage('00000000-0000-0000-0000-0000000000f2'), '=', 2),
  'aditamento mantém cobertura sem lacunas nem sobreposição');
select pg_temp.logout();

-- -----------------------------------------------------------------------------
-- Admin: locação simultânea autorizada; exclusão bloqueada com locação em aberto
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select lives_ok($$
  insert into public.rentals (driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount, allow_concurrent)
  values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000e5', private.today_br(), private.today_br() + 30,
          private.today_br() + 7, 'semanal', 1000, true)
$$, 'admin autoriza segunda locação para o mesmo motorista');
select throws_ok($$update public.vehicles set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000e5'$$,
  'P0001', null, 'veículo com locação em aberto não pode ser excluído');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select is((select count(*)::int from public.rentals), 0, 'usuário inativo não vê locações');
select pg_temp.logout();

select * from finish();
rollback;
