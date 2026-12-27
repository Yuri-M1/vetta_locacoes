-- Testes das vistorias (Fase 7): criação, validação, fotos obrigatórias, conclusão imutável,
-- km da devolução, cancelamento e segurança.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(32);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000007a2', 'gerente7@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Vistoria"}'),
  ('00000000-0000-0000-0000-0000000007a3', 'operador7@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Vistoria"}');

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
  ('00000000-0000-0000-0000-0000000007d1', 'Motorista Vistoria', '27182818205', '1990-01-01', '+5511900000071', '90000000071', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-0000000007e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'VIS1A01', '27182818286', 'flex', 10000);

select pg_temp.login('00000000-0000-0000-0000-0000000007a3');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount) values
  ('00000000-0000-0000-0000-0000000007f1', '00000000-0000-0000-0000-0000000007d1', '00000000-0000-0000-0000-0000000007e1',
   private.today_br(), private.today_br() + 27, private.today_br() + 7, 'semanal', 700);

-- Checklist completo (lataria com avaria) usado nos testes.
create or replace function pg_temp.checklist(p_lataria text default 'avaria') returns jsonb language sql as $$
  select jsonb_build_object(
    'lataria', jsonb_build_object('status', p_lataria, 'note', 'Risco na porta traseira direita'),
    'pintura', '{"status":"ok"}'::jsonb, 'vidros', '{"status":"ok"}'::jsonb, 'farois', '{"status":"ok"}'::jsonb,
    'pneus', '{"status":"ok"}'::jsonb, 'retrovisores', '{"status":"ok"}'::jsonb, 'bancos', '{"status":"ok"}'::jsonb,
    'painel', '{"status":"ok"}'::jsonb, 'ar_condicionado', '{"status":"ok"}'::jsonb, 'limpeza', '{"status":"ok"}'::jsonb)
$$;
create or replace function pg_temp.photo(p_inspection uuid, p_kind text) returns void language sql as $$
  insert into public.inspection_photos (inspection_id, kind, storage_path, thumb_path, mime_type, size_bytes, sha256)
  values (p_inspection, p_kind::public.inspection_photo_kind, p_inspection || '/' || p_kind || '/' || gen_random_uuid() || '.jpg', null,
          'image/jpeg', 1000, repeat('a', 64))
$$;
create or replace function pg_temp.all_photos(p_inspection uuid) returns void language sql as $$
  select pg_temp.photo(p_inspection, k)
    from unnest(array['frente', 'traseira', 'lateral_esquerda', 'lateral_direita', 'interior', 'painel', 'pneus', 'para_brisa']) k
$$;
create or replace function pg_temp.insp(p_kind text) returns uuid language sql as $$
  select id from public.inspections where rental_id = '00000000-0000-0000-0000-0000000007f1' and kind = p_kind::public.inspection_kind and status <> 'cancelada'
$$;

-- -----------------------------------------------------------------------------
-- Segurança
-- -----------------------------------------------------------------------------
select pg_temp.logout();
set local role anon;
select throws_ok('select * from public.inspections', '42501', null, 'anon não lê vistorias');
select throws_ok($$select public.inspection_create('00000000-0000-0000-0000-0000000007f1', 'entrega')$$, '42501', null, 'anon não cria vistoria');
reset role;

select pg_temp.login('00000000-0000-0000-0000-0000000007a3');
select throws_ok($$insert into public.inspections (kind, rental_id, vehicle_id, driver_id)
  values ('entrega', '00000000-0000-0000-0000-0000000007f1', '00000000-0000-0000-0000-0000000007e1', '00000000-0000-0000-0000-0000000007d1')$$,
  '42501', null, 'vistoria não é gravada diretamente na tabela');

-- -----------------------------------------------------------------------------
-- Entrega
-- -----------------------------------------------------------------------------
select lives_ok($$select public.inspection_create('00000000-0000-0000-0000-0000000007f1', 'entrega')$$, 'operador inicia vistoria de entrega antes da ativação');
select results_eq(
  $$select status::text, odometer_km, vehicle_id, driver_id from public.inspections where id = pg_temp.insp('entrega')$$,
  $$values ('rascunho', 10000, '00000000-0000-0000-0000-0000000007e1'::uuid, '00000000-0000-0000-0000-0000000007d1'::uuid)$$,
  'rascunho vinculado ao veículo e ao motorista, com a km atual do veículo'
);
select throws_ok($$select public.inspection_create('00000000-0000-0000-0000-0000000007f1', 'entrega')$$, '23505', null, 'uma vistoria de entrega por locação e veículo');
select throws_ok($$select public.inspection_create('00000000-0000-0000-0000-0000000007f1', 'devolucao')$$, 'P0001', null, 'devolução só com a locação em andamento');
select throws_ok($$update public.inspections set notes = 'x' where id = pg_temp.insp('entrega')$$, '42501', null, 'alteração direta é recusada');

select throws_ok(format($$select public.inspection_save(%L, now(), 10000, 8::smallint, 'bom', '{"motor": {"status": "ok"}}', '{}', null)$$, pg_temp.insp('entrega')),
  '22023', null, 'item de checklist desconhecido é recusado');
select throws_ok(format($$select public.inspection_save(%L, now(), 10000, 8::smallint, 'bom', '{"lataria": {"status": "talvez"}}', '{}', null)$$, pg_temp.insp('entrega')),
  '22023', null, 'situação de item inválida é recusada');
select throws_ok(format($$select public.inspection_save(%L, now(), 10000, 8::smallint, 'bom', '{}', '{"som"}', null)$$, pg_temp.insp('entrega')),
  '22023', null, 'acessório desconhecido é recusado');
select throws_ok(format($$select public.inspection_save(%L, now() + interval '1 day', 10000, 8::smallint, 'bom', '{}', '{}', null)$$, pg_temp.insp('entrega')),
  '22023', null, 'data futura é recusada');
select throws_ok(format($$select public.inspection_save(%L, now(), 10000, 9::smallint, 'bom', '{}', '{}', null)$$, pg_temp.insp('entrega')),
  '23514', null, 'combustível acima de 8/8 é recusado');

select lives_ok(format($$select public.inspection_save(%L, now() - interval '5 minutes', 10012, 6::smallint, 'bom', %L, '{"macaco","estepe","macaco"}', '  Entregue lavado.  ')$$,
  pg_temp.insp('entrega'), pg_temp.checklist()), 'dados da vistoria gravados');
select results_eq(
  $$select odometer_km, fuel_level::int, accessories, notes from public.inspections where id = pg_temp.insp('entrega')$$,
  $$values (10012, 6, array['estepe', 'macaco'], 'Entregue lavado.')$$,
  'acessórios sem repetição e observação aparada'
);

select throws_ok(format($$select public.inspection_finish(%L)$$, pg_temp.insp('entrega')), '23514', 'Faltam fotos: frente, traseira, lateral_esquerda, lateral_direita, interior, painel, pneus, para_brisa.',
  'conclusão exige as 8 fotos obrigatórias');
select lives_ok(format($$select pg_temp.all_photos(%L)$$, pg_temp.insp('entrega')), 'operador envia as fotos');
select throws_ok(format($$select public.inspection_finish(%L)$$, pg_temp.insp('entrega')), '23514', 'Há itens com avaria: fotografe os detalhes das avarias.',
  'item com avaria exige foto da avaria');
select throws_ok(
  format($$insert into public.inspection_photos (inspection_id, kind, storage_path, mime_type, size_bytes, sha256) values (%L, 'avaria', 'outra/avaria/x.jpg', 'image/jpeg', 10, %L)$$,
    pg_temp.insp('entrega'), repeat('b', 64)),
  '23514', null, 'foto fora da pasta da vistoria é recusada');
select lives_ok(format($$select pg_temp.photo(%L, 'avaria')$$, pg_temp.insp('entrega')), 'foto da avaria');
select lives_ok(format($$select public.inspection_finish(%L)$$, pg_temp.insp('entrega')), 'vistoria de entrega concluída');
select is(
  (select count(*)::int from public.rental_events where rental_id = '00000000-0000-0000-0000-0000000007f1' and kind = 'vistoria'),
  1, 'conclusão registrada no histórico da locação'
);

-- Imutável depois de concluída
select throws_ok(format($$select pg_temp.photo(%L, 'avaria')$$, pg_temp.insp('entrega')), 'P0001', null, 'concluída não recebe fotos');
select throws_ok(format($$delete from public.inspection_photos where inspection_id = %L$$, pg_temp.insp('entrega')), 'P0001', null, 'concluída não perde fotos');
select throws_ok(format($$select public.inspection_save(%L, now(), 1, 0::smallint, 'ruim', '{}', '{}', null)$$, pg_temp.insp('entrega')), 'P0001', null, 'concluída não é alterada');
select throws_ok(format($$select public.inspection_cancel(%L, 'Erro')$$, pg_temp.insp('entrega')), '42501', null, 'operador não cancela vistoria concluída');

-- -----------------------------------------------------------------------------
-- Devolução
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000007a2');
select public.rental_activate('00000000-0000-0000-0000-0000000007f1', 10012);
select lives_ok($$select public.inspection_create('00000000-0000-0000-0000-0000000007f1', 'devolucao')$$, 'vistoria de devolução com a locação ativa');
select pg_temp.all_photos(pg_temp.insp('devolucao'));
select public.inspection_save(pg_temp.insp('devolucao'), now(), 9000, 2::smallint, 'regular', pg_temp.checklist('ok'), '{"estepe"}', null);
select throws_ok(format($$select public.inspection_finish(%L)$$, pg_temp.insp('devolucao')), '23514', 'A quilometragem da devolução (9000) é menor que a da entrega (10012).',
  'km da devolução não pode ser menor que a da entrega');
select public.inspection_save(pg_temp.insp('devolucao'), now(), 11250, 2::smallint, 'regular', pg_temp.checklist('ok'), '{"estepe"}', null);
select lives_ok(format($$select public.inspection_finish(%L)$$, pg_temp.insp('devolucao')), 'devolução concluída');

-- Cancelamento por gerente libera nova vistoria do mesmo tipo
select throws_ok(format($$select public.inspection_cancel(%L, '  ')$$, pg_temp.insp('entrega')), '22023', null, 'cancelamento exige motivo');
select lives_ok(format($$select public.inspection_cancel(%L, 'Fotos trocadas')$$, pg_temp.insp('entrega')), 'gerente cancela vistoria concluída');
select lives_ok($$select public.inspection_create('00000000-0000-0000-0000-0000000007f1', 'entrega')$$, 'nova vistoria de entrega depois do cancelamento');

select * from finish();
rollback;
