-- Ajustes de 22/12/2026: modelos "Contrato de locação" e "Contrato de locação + compra",
-- um modelo vigente por tipo, tipo de contrato na locação e representante legal da locadora.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(24);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000a0a1', 'admin10@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Modelos"}'),
  ('00000000-0000-0000-0000-00000000a0a3', 'operador10@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Modelos"}');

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
create or replace function pg_temp.current_of(k public.contract_kind) returns uuid language sql as $$
  select id from public.contract_templates where is_current and kind = k
$$;

-- -----------------------------------------------------------------------------
-- Modelos semeados
-- -----------------------------------------------------------------------------
select is((select count(*)::int from public.contract_templates where is_current), 2, 'um modelo vigente por tipo de contrato');
select is((select name from public.contract_templates where id = pg_temp.current_of('locacao')), 'Contrato de locação',
  'modelo vigente de locação: texto do locador');
select is((select name from public.contract_templates where id = pg_temp.current_of('locacao_compra')), 'Contrato de locação + compra',
  'modelo vigente de locação + compra');
select ok((select bool_and(layout = 'secoes' and not legal_reviewed and published_at is not null)
             from public.contract_templates where is_current),
  'modelos novos publicados em seções e com revisão jurídica pendente');
select ok((select layout = 'clausulas' and not is_current from public.contract_templates where version = 1),
  'modelo v1 (cláusulas) fica no histórico');
select ok(not exists (select 1 from public.contract_templates where published_at is null and name like '%(locador PF ou PJ)'),
  'rascunho automático do locador PF/PJ removido');
select ok((select clauses::text like '%{{locacao.valor_total}}%' and clauses::text not like '%Winner%'
             from public.contract_templates where id = pg_temp.current_of('locacao')),
  'modelo de locação usa os dados da locação (sem nomes fixos de empresa)');
select ok((select clauses::text like '%propriedade do locatário%' from public.contract_templates where id = pg_temp.current_of('locacao_compra')),
  'modelo de locação + compra prevê a transferência do veículo');

-- -----------------------------------------------------------------------------
-- Guarda dos modelos
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000a0a1');
select lives_ok(format($$select public.contract_template_new_draft(%L)$$, pg_temp.current_of('locacao_compra')),
  'admin cria rascunho do modelo de locação + compra');
select lives_ok(format($$select public.contract_template_new_draft(%L)$$, pg_temp.current_of('locacao')),
  'rascunho de outro tipo pode coexistir');
select throws_ok(format($$select public.contract_template_new_draft(%L)$$, pg_temp.current_of('locacao')), 'P0001', null,
  'um rascunho por tipo');
select is((select kind::text || '/' || layout from public.contract_templates where published_at is null and kind = 'locacao_compra'),
  'locacao_compra/secoes', 'rascunho herda tipo e diagramação');
update public.contract_templates set kind = 'locacao', layout = 'clausulas' where published_at is null and kind = 'locacao_compra';
select is((select count(*)::int from public.contract_templates where published_at is null and kind = 'locacao_compra' and layout = 'secoes'), 1,
  'tipo e diagramação não mudam depois de criados');
select lives_ok($$update public.contract_templates set clauses = '[{"title":"","text":"Preâmbulo sem título."}]'
                   where published_at is null and kind = 'locacao_compra'$$,
  'layout em seções aceita seção sem título');
select throws_ok($$insert into public.contract_templates (name, clauses) values ('Cláusulas', '[{"title":"","text":"Sem título."}]')$$,
  '23514', null, 'layout em cláusulas exige título');

select lives_ok(format($$select public.contract_template_publish(%L)$$,
    (select id from public.contract_templates where published_at is null and kind = 'locacao_compra')),
  'publica a nova versão de locação + compra');
select is((select count(*)::int from public.contract_templates where is_current), 2, 'publicar troca só o vigente do mesmo tipo');
select is((select name from public.contract_templates where id = pg_temp.current_of('locacao')), 'Contrato de locação',
  'modelo de locação continua vigente');
select pg_temp.logout();

-- -----------------------------------------------------------------------------
-- Locação: tipo de contrato e geração
-- -----------------------------------------------------------------------------
insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date, status) values
  ('00000000-0000-0000-0000-00000000a0d1', 'Motorista Compra', '29537914852', '1990-01-01', '+5511900000101', '90000000101', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-00000000a0e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'MOD1A01', '27182818286', 'flex', 1000);
insert into storage.objects (bucket_id, name) values
  ('contracts', '00000000-0000-0000-0000-00000000a0f1/00000000-0000-0000-0000-00000000a501/original.pdf'),
  ('contracts', '00000000-0000-0000-0000-00000000a0f1/00000000-0000-0000-0000-00000000a501/assinado-1.pdf');

select pg_temp.login('00000000-0000-0000-0000-00000000a0a3');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount, contract_kind)
values ('00000000-0000-0000-0000-00000000a0f1', '00000000-0000-0000-0000-00000000a0d1', '00000000-0000-0000-0000-00000000a0e1',
        private.today_br(), private.today_br() + 27, private.today_br() + 7, 'semanal', 600, 'locacao_compra');
select is((select contract_kind::text from public.rentals where id = '00000000-0000-0000-0000-00000000a0f1'), 'locacao_compra',
  'locação guarda o tipo de contrato escolhido');
select throws_ok(format($$select public.contract_register_generated('00000000-0000-0000-0000-00000000a0f1', '00000000-0000-0000-0000-00000000a501', 1, %L,
    '{"a":1}', '00000000-0000-0000-0000-00000000a0f1/00000000-0000-0000-0000-00000000a501/original.pdf', repeat('a', 64), 1000)$$,
    pg_temp.current_of('locacao')), 'P0001', null, 'modelo de outro tipo é recusado na geração');
select lives_ok(format($$select public.contract_register_generated('00000000-0000-0000-0000-00000000a0f1', '00000000-0000-0000-0000-00000000a501', 1, %L,
    '{"a":1}', '00000000-0000-0000-0000-00000000a0f1/00000000-0000-0000-0000-00000000a501/original.pdf', repeat('a', 64), 1000)$$,
    pg_temp.current_of('locacao_compra')), 'gera com o modelo de locação + compra');
select lives_ok($$select public.contract_register_signed('00000000-0000-0000-0000-00000000a501',
    '00000000-0000-0000-0000-00000000a0f1/00000000-0000-0000-0000-00000000a501/assinado-1.pdf', repeat('b', 64), 1500, 'assinado.pdf',
    private.today_br(), true, true)$$, 'contrato assinado');
select throws_ok($$update public.rentals set contract_kind = 'locacao' where id = '00000000-0000-0000-0000-00000000a0f1'$$,
  'P0001', null, 'com contrato assinado, o tipo de contrato não muda');

-- -----------------------------------------------------------------------------
-- Representante legal da locadora
-- -----------------------------------------------------------------------------
select pg_temp.logout();
select throws_ok($$update public.company_settings set legal_rep_cpf = '12345678900' where id = 1$$, '23514', null,
  'CPF do representante legal é validado');

select * from finish();
rollback;
