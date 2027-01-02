-- Cadastro público do motorista interessado e análise pela locadora.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(31);

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'email', 'x@teste.local')::text, true);
end $$;
create or replace function pg_temp.service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('app.tenant_id', '', true);
end $$;
create or replace function pg_temp.su() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', true);
end $$;

-- Dados de um cadastro completo (o servidor já validou e normalizou).
create or replace function pg_temp.lead(cpf text, name text default 'João da Silva Teste') returns jsonb language sql as $$
  select jsonb_build_object(
    'full_name', name, 'rg', '1234567', 'cpf', cpf, 'whatsapp', '+5521999990025', 'email', 'Joao25@Teste.local', 'instagram', 'joao.app',
    'home_address', 'Rua das Flores, 100, Centro, Rio de Janeiro - RJ', 'parking_same_as_home', true,
    'parking_address', 'Rua das Flores, 100, Centro, Rio de Janeiro - RJ',
    'km_per_day', 250, 'work_start', '06:00', 'work_end', '18:00', 'apps', jsonb_build_array('uber', '99'), 'app_experience', '2-4',
    'black_category', false, 'private_rides', true, 'has_garage', true, 'model_interest', 'BYD Dolphin', 'can_afford', true,
    'other_occupation', false, 'ev_experience', false,
    'ref1_name', 'Maria Silva', 'ref1_phone', '+5521988880001', 'ref1_relation', 'Mãe',
    'ref2_name', 'Pedro Souza', 'ref2_phone', '+5521988880002', 'ref2_relation', 'Amigo',
    'consent_text', 'Declaro que as informações são verdadeiras e autorizo o tratamento dos meus dados.',
    'utm', jsonb_build_object('utm_source', 'meta', 'utm_campaign', 'dolphin'))
$$;
grant execute on function pg_temp.lead(text, text) to service_role;

select public.tenant_signup('Locadora Interessados B', 'dono25@teste.local', repeat('e', 64));
create temp table b as select id from public.tenants where owner_email = 'dono25@teste.local';
grant select on b to authenticated, service_role;

select set_config('app.tenant_id', '', false);
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000025a1', 'admin25@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Interessados"}'),
  ('00000000-0000-0000-0000-0000000025a2', 'gerente25@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Interessados"}'),
  ('00000000-0000-0000-0000-0000000025b1', 'dono25@teste.local', json_build_object('role', 'admin', 'tenant_id', (select id from b))::jsonb, '{"full_name":"Dono B"}');
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);

insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, fuel, odometer_km) values
  ('00000000-0000-0000-0000-0000000025e1', 'BYD', 'Dolphin', 2024, 2025, 'Cinza', 'INT5A01', 'eletrico', 1000),
  ('00000000-0000-0000-0000-0000000025e2', 'Fiat', 'Mobi', 2022, 2022, 'Branco', 'INT5A02', 'flex', 1000);
insert into public.vehicle_listings (id, vehicle_id, weekly_price, deposit_amount, deposit_installments, maintenance_by, insurance_by, public_code, active) values
  ('00000000-0000-0000-0000-0000000025c1', '00000000-0000-0000-0000-0000000025e1', 1590, 4000, 4, 'locador', 'locador', 'dolphin25x', true),
  ('00000000-0000-0000-0000-0000000025c2', '00000000-0000-0000-0000-0000000025e2', 900, 0, 1, 'motorista', 'motorista', 'mobi25xyz', false);

update public.company_settings set trade_name = 'Vetta Locações' where tenant_id = '00000000-0000-4000-a000-000000000001';

-- Código público ------------------------------------------------------------------
select ok(private.random_code() ~ '^[0-9a-f]{10}$', 'código gerado automaticamente (10 caracteres)');
update public.vehicle_listings set public_code = 'outrocodigo' where id = '00000000-0000-0000-0000-0000000025c1';
select is((select public_code from public.vehicle_listings where id = '00000000-0000-0000-0000-0000000025c1'), 'dolphin25x', 'o código do link não muda');
select is((select (public.vehicle_listing_ad('00000000-0000-0000-0000-0000000025e1')) ->> 'public_code'), 'dolphin25x', 'anúncio devolve o código');

-- Acesso às funções públicas -----------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000025a1');
select throws_ok($$select public.driver_signup_info('dolphin25x')$$, '42501', null, 'usuário logado não chama as funções do formulário público');
select throws_ok($$select public.driver_lead_create('dolphin25x', '{}', null, null)$$, '42501', null, 'nem cria interessado direto');

select pg_temp.service();
select is((select (i ->> 'accepting') || '|' || (i ->> 'company_name') || '|' || (i ->> 'fuel') from public.driver_signup_info('DOLPHIN25X') i),
  'true|Vetta Locações|eletrico', 'dados públicos do anúncio (código sem diferenciar maiúsculas)');
select is((select (i ->> 'accepting') from public.driver_signup_info('mobi25xyz') i), 'false', 'anúncio pausado não recebe cadastros');
select is(public.driver_signup_info('naoexiste'), null, 'código inexistente');

select throws_ok($$select public.driver_lead_create('mobi25xyz', pg_temp.lead('52998224725'), repeat('a', 64), repeat('f', 64))$$,
  'P0001', 'Este anúncio não está mais recebendo cadastros.', 'anúncio pausado recusa');
select throws_ok($$select public.driver_lead_create('dolphin25x', pg_temp.lead('11111111111'), repeat('a', 64), repeat('f', 64))$$,
  '23514', null, 'CPF inválido é recusado no banco');
select lives_ok($$select public.driver_lead_create('dolphin25x', pg_temp.lead('52998224725'), repeat('a', 64), repeat('f', 64))$$,
  'cadastro criado');
create temp table l1 as select id from public.driver_leads where cpf = '52998224725';
grant select on l1 to authenticated, service_role;
select is((select status::text || '|' || email || '|' || vehicle_label || '|' || array_to_string(apps, ',') || '|' || (utm ->> 'utm_source')
             from public.driver_leads where id = (select id from l1)),
  'enviando|joao25@teste.local|BYD Dolphin 2024/2025|uber,99|meta', 'interessado em envio, com veículo, aplicativos e origem');

-- Envio dos documentos
select throws_ok($$select public.driver_lead_submit((select id from l1), repeat('0', 64), '[]')$$, 'P0002', null, 'token errado não conclui');
select throws_ok(format($$select public.driver_lead_submit(%L, %L, %L)$$, (select id from l1), repeat('f', 64),
    jsonb_build_array(jsonb_build_object('kind', 'cnh', 'path', (select id from l1) || '/cnh/00000000-0000-0000-0000-0000000025f1.pdf', 'mime_type', 'application/pdf', 'size_bytes', 1000))),
  '22023', 'Anexe a CNH e o comprovante de residência.', 'exige CNH e comprovante');
select is((select jsonb_array_length(r -> 'admins') || '|' || (r ->> 'company_name') || '|' || (r ->> 'email')
             from public.driver_lead_submit((select id from l1), repeat('f', 64), jsonb_build_array(
               jsonb_build_object('kind', 'cnh', 'path', (select id from l1) || '/cnh/00000000-0000-0000-0000-0000000025f1.pdf', 'mime_type', 'application/pdf', 'size_bytes', 1000),
               jsonb_build_object('kind', 'comprovante_residencia', 'path', (select id from l1) || '/comprovante_residencia/00000000-0000-0000-0000-0000000025f2.jpg', 'mime_type', 'image/jpeg', 'size_bytes', 2000))) r),
  (select count(*)::int from public.profiles where tenant_id = '00000000-0000-4000-a000-000000000001' and role = 'admin' and active and email is not null)
    || '|Vetta Locações|joao25@teste.local',
  'cadastro concluído devolve os administradores para o e-mail');
select is((select status::text from public.driver_leads where id = (select id from l1)), 'em_analise', 'interessado em análise');
select throws_ok($$select public.driver_lead_submit((select id from l1), repeat('f', 64), '[]')$$, 'P0002', null, 'não conclui duas vezes');

-- Limite por conexão: 5 por hora (1 já usado acima).
select lives_ok($$select public.driver_lead_create('dolphin25x', pg_temp.lead(c), repeat('b', 64), repeat('f', 64))
                  from unnest(array['16180339805', '27182818205', '31415926590', '14142135651', '17320508052']) c
                 limit 5$$, 'cinco cadastros da mesma conexão');
select throws_ok($$select public.driver_lead_create('dolphin25x', pg_temp.lead('52998224725'), repeat('b', 64), repeat('f', 64))$$,
  'RT429', null, 'o sexto é recusado');

-- Locadora ------------------------------------------------------------------------
select pg_temp.su();
select ok((select count(*) from public.notifications where kind = 'driver_lead.new' and entity_id = (select id from l1)) >= 1,
  'administradores recebem aviso no sistema');

select pg_temp.login('00000000-0000-0000-0000-0000000025a1');
select is((select count(*)::int from public.driver_leads where vehicle_id = '00000000-0000-0000-0000-0000000025e1'), 1,
  'administrador vê só os cadastros concluídos');
select is((select count(*)::int from public.driver_lead_files where lead_id = (select id from l1)), 2, 'e os documentos');

select pg_temp.login('00000000-0000-0000-0000-0000000025a2');
select is((select count(*)::int from public.driver_leads), 0, 'gerente não vê os interessados');
select throws_ok($$select public.driver_lead_decide((select id from l1), true)$$, '42501', null, 'nem decide');

select pg_temp.login('00000000-0000-0000-0000-0000000025b1');
select is((select count(*)::int from public.driver_leads), 0, 'outra locadora não vê');

select pg_temp.login('00000000-0000-0000-0000-0000000025a1');
select throws_ok($$select public.driver_lead_decide((select id from l1), false, ' ')$$, '22023', null, 'reprovar exige motivo');
select is((select (r ->> 'approved') || '|' || (r ->> 'note') from public.driver_lead_decide((select id from l1), false, 'Envie a CNH legível.') r),
  'false|Envie a CNH legível.', 'reprovado com motivo');
select is((select (r ->> 'approved') from public.driver_lead_decide((select id from l1), true) r), 'true', 'nova análise: aprovado');
select is((select status::text || '|' || coalesce(decision_note, '∅') || '|' || (decided_by = '00000000-0000-0000-0000-0000000025a1')::text
             from public.driver_leads where id = (select id from l1)), 'aprovado|∅|true', 'decisão registrada');

insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, cnh_number, cnh_category, cnh_expiry_date, status) values
  ('00000000-0000-0000-0000-0000000025d1', 'João da Silva Teste', '80818283890', '1990-01-01', '+5521999990025', '90000000251', 'B', private.today_br() + 365, 'em_analise');
select lives_ok($$select public.driver_lead_link_driver((select id from l1), '00000000-0000-0000-0000-0000000025d1')$$, 'motorista ligado ao interessado');

-- Limpeza dos envios que não terminaram
select pg_temp.su();
update public.driver_leads set created_at = now() - interval '3 days'
 where vehicle_id = '00000000-0000-0000-0000-0000000025e1' and status = 'enviando';
select private.driver_leads_cleanup();
select is((select count(*)::int from public.driver_leads where vehicle_id = '00000000-0000-0000-0000-0000000025e1'), 1,
  'cadastros incompletos há mais de 2 dias são apagados; o concluído fica');

select * from finish();
rollback;
