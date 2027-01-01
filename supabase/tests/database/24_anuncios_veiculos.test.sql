-- Anúncio de veículo para locação e publicação no Instagram @rodatrampo (com aprovação da plataforma).
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(35);

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'email', 'x@teste.local')::text, true);
end $$;
create or replace function pg_temp.su() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Locadora B (para o isolamento) e usuários.
select public.tenant_signup('Locadora Anúncio B', 'dono24@teste.local', repeat('d', 64));
create temp table b as select id from public.tenants where owner_email = 'dono24@teste.local';
grant select on b to authenticated;

select set_config('app.tenant_id', '', false);
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000024a1', 'admin24@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Anúncio"}'),
  ('00000000-0000-0000-0000-0000000024a2', 'gerente24@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Anúncio"}'),
  ('00000000-0000-0000-0000-0000000024a3', 'operador24@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Anúncio"}'),
  ('00000000-0000-0000-0000-0000000024b1', 'dono24@teste.local', json_build_object('role', 'admin', 'tenant_id', (select id from b))::jsonb, '{"full_name":"Dono B"}'),
  ('00000000-0000-0000-0000-0000000024f1', 'plataforma24@teste.local', '{"platform_admin":true}', '{"full_name":"Plataforma"}');
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);

insert into public.vehicles (id, brand, model, version, manufacture_year, model_year, color, plate, fuel, odometer_km, status) values
  ('00000000-0000-0000-0000-0000000024e1', 'BYD', 'Dolphin', 'GS 180EV', 2024, 2025, 'Cinza', 'ANC4A01', 'eletrico', 1000, 'disponivel'),
  ('00000000-0000-0000-0000-0000000024e2', 'Fiat', 'Mobi', null, 2022, 2022, 'Branco', 'ANC4A02', 'flex', 50000, 'em_manutencao'),
  ('00000000-0000-0000-0000-0000000024e3', 'VW', 'Gol', null, 2020, 2020, 'Prata', 'ANC4A03', 'flex', 80000, 'vendido');
update public.company_settings set trade_name = 'Conexxa Locações', whatsapp = '+5561999990024'
 where tenant_id = '00000000-0000-4000-a000-000000000001';

-- Condições do anúncio ---------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000024a3');
select throws_ok($$insert into public.vehicle_listings (vehicle_id, weekly_price, deposit_amount, deposit_installments, maintenance_by, insurance_by)
                   values ('00000000-0000-0000-0000-0000000024e1', 1590, 4000, 4, 'locador', 'locador')$$,
  '42501', null, 'operador não cadastra o anúncio');

select pg_temp.login('00000000-0000-0000-0000-0000000024a2');
select lives_ok($$insert into public.vehicle_listings (id, vehicle_id, weekly_price, deposit_amount, deposit_installments, maintenance_by, insurance_by, notes)
                  values ('00000000-0000-0000-0000-0000000024c1', '00000000-0000-0000-0000-0000000024e1', 1590, 4000, 3, 'locador', 'dividido', '  Km livre.  ')$$,
  'gerente cadastra o anúncio');
select is((select deposit_installment_amount from public.vehicle_listings where id = '00000000-0000-0000-0000-0000000024c1'),
  1333.33::numeric, 'parcela do caução calculada no banco (4.000 ÷ 3)');
select is((select notes from public.vehicle_listings where id = '00000000-0000-0000-0000-0000000024c1'), 'Km livre.', 'observação sem espaços nas pontas');
select is((select created_by from public.vehicle_listings where id = '00000000-0000-0000-0000-0000000024c1'),
  '00000000-0000-0000-0000-0000000024a2'::uuid, 'autor registrado');
select throws_ok($$insert into public.vehicle_listings (vehicle_id, weekly_price, maintenance_by, insurance_by)
                   values ('00000000-0000-0000-0000-0000000024e1', 1200, 'motorista', 'motorista')$$,
  '23505', null, 'um anúncio por veículo');
select throws_ok($$insert into public.vehicle_listings (vehicle_id, weekly_price, maintenance_by, insurance_by)
                   values ('00000000-0000-0000-0000-0000000024e3', 900, 'motorista', 'motorista')$$,
  '23514', 'Veículo não encontrado, excluído ou vendido.', 'veículo vendido não é anunciado');
select throws_ok($$insert into public.vehicle_listings (vehicle_id, weekly_price, deposit_amount, deposit_installments, maintenance_by, insurance_by)
                   values ('00000000-0000-0000-0000-0000000024e2', 900, 0, 2, 'motorista', 'motorista')$$,
  '23514', null, 'sem caução não há parcelas');
select throws_ok($$insert into public.vehicle_listings (vehicle_id, weekly_price, maintenance_by, insurance_by)
                   values ('00000000-0000-0000-0000-0000000024e2', 0, 'motorista', 'motorista')$$,
  '23514', null, 'valor semanal precisa ser positivo');
select lives_ok($$insert into public.vehicle_listings (id, vehicle_id, weekly_price, maintenance_by, insurance_by)
                  values ('00000000-0000-0000-0000-0000000024c2', '00000000-0000-0000-0000-0000000024e2', 900, 'motorista', 'motorista')$$,
  'veículo em manutenção pode ter as condições cadastradas');
select throws_ok($$update public.vehicle_listings set vehicle_id = '00000000-0000-0000-0000-0000000024e1' where id = '00000000-0000-0000-0000-0000000024c2'$$,
  '22023', null, 'o anúncio não muda de veículo');
select throws_ok($$delete from public.vehicle_listings where id = '00000000-0000-0000-0000-0000000024c2'$$,
  '42501', null, 'sem exclusão (desativa-se)');

select pg_temp.login('00000000-0000-0000-0000-0000000024a3');
select is((select count(*)::int from public.vehicle_listings where vehicle_id::text like '00000000-0000-0000-0000-0000000024e%'), 2, 'operador vê os anúncios');
update public.vehicle_listings set weekly_price = 1 where id = '00000000-0000-0000-0000-0000000024c1';
select is((select weekly_price from public.vehicle_listings where id = '00000000-0000-0000-0000-0000000024c1'), 1590.00::numeric, 'operador não altera valores');
select is((select (a ->> 'company_name') || '|' || (a ->> 'model_year') || '|' || (a ->> 'deposit_installment_amount') || '|' || (a ->> 'insurance_by')
             from public.vehicle_listing_ad('00000000-0000-0000-0000-0000000024e1') a),
  'Conexxa Locações|2025|1333.33|dividido', 'dados da arte: locadora, ano, parcela do caução e custos');

-- Pedido de publicação ----------------------------------------------------------
select throws_ok($$select public.listing_post_request('00000000-0000-0000-0000-0000000024c1',
                   '00000000-0000-0000-0000-0000000024e1/anuncios/00000000-0000-0000-0000-0000000024aa.jpg', 'Legenda do anúncio')$$,
  '42501', null, 'operador não pede publicação');
select throws_ok($$insert into public.listing_posts (listing_id, vehicle_id, image_path, caption, snapshot)
                   values ('00000000-0000-0000-0000-0000000024c1', '00000000-0000-0000-0000-0000000024e1',
                           '00000000-0000-0000-0000-0000000024e1/anuncios/00000000-0000-0000-0000-0000000024aa.jpg', 'Legenda qualquer', '{}')$$,
  '42501', null, 'pedido não é gravado direto pela API');

select pg_temp.login('00000000-0000-0000-0000-0000000024a1');
select throws_ok($$select public.listing_post_request('00000000-0000-0000-0000-0000000024c2',
                   '00000000-0000-0000-0000-0000000024e2/anuncios/00000000-0000-0000-0000-0000000024aa.jpg', 'Legenda do anúncio')$$,
  'P0001', 'Só é possível anunciar veículo disponível.', 'veículo indisponível não é publicado');
select throws_ok($$select public.listing_post_request('00000000-0000-0000-0000-0000000024c1',
                   '00000000-0000-0000-0000-0000000024e2/anuncios/00000000-0000-0000-0000-0000000024aa.jpg', 'Legenda do anúncio')$$,
  '22023', 'Imagem do anúncio inválida.', 'imagem precisa estar na pasta do próprio veículo');
select lives_ok($$select public.listing_post_request('00000000-0000-0000-0000-0000000024c1',
                  '00000000-0000-0000-0000-0000000024e1/anuncios/00000000-0000-0000-0000-0000000024aa.jpg', 'BYD Dolphin 2024/2025 para motorista de app')$$,
  'administrador pede a publicação');
select is((select status::text || '|' || (snapshot ->> 'weekly_price') || '|' || (snapshot ->> 'brand') from public.listing_posts
            where listing_id = '00000000-0000-0000-0000-0000000024c1'),
  'pendente|1590.00|BYD', 'pedido pendente com a fotografia dos valores');
select throws_ok($$select public.listing_post_request('00000000-0000-0000-0000-0000000024c1',
                   '00000000-0000-0000-0000-0000000024e1/anuncios/00000000-0000-0000-0000-0000000024ab.jpg', 'Outra legenda do anúncio')$$,
  'P0001', 'Já existe um pedido de publicação em análise para este veículo.', 'um pedido em análise por veículo');

-- Isolamento: a locadora B não vê nem usa o anúncio da A.
select pg_temp.login('00000000-0000-0000-0000-0000000024b1');
select is((select count(*)::int from public.listing_posts where listing_id = '00000000-0000-0000-0000-0000000024c1'), 0, 'outra locadora não vê o pedido');
select is((select count(*)::int from public.vehicle_listings where id = '00000000-0000-0000-0000-0000000024c1'), 0, 'nem o anúncio');
select throws_ok($$select public.listing_post_cancel((select id from public.listing_posts limit 1))$$,
  'P0002', null, 'nem cancela pedido alheio');

-- Plataforma -------------------------------------------------------------------
select pg_temp.su();
create temp table post as select id from public.listing_posts where listing_id = '00000000-0000-0000-0000-0000000024c1';
grant select on post to authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000024a1');
select throws_ok($$select * from public.platform_listing_posts()$$,'42501', null, 'locadora não acessa a fila da plataforma');
select is((select count(*)::int from public.listing_posts where listing_id = '00000000-0000-0000-0000-0000000024c1'), 1, 'locadora vê o próprio pedido');

select pg_temp.login('00000000-0000-0000-0000-0000000024f1');
select is((select tenant_name || '|' || requested_by_name from public.platform_listing_posts('pendente')
            where vehicle_id = '00000000-0000-0000-0000-0000000024e1'),
  'Vetta Locações|Admin Anúncio', 'plataforma vê o pedido com a locadora e o autor');
select throws_ok($$select public.platform_listing_post_reject((select id from post), ' ')$$,
  '22023', null, 'recusa exige motivo');
select lives_ok($$select * from public.platform_listing_post_claim((select id from post),
                  'Legenda revisada pela plataforma')$$, 'aprovação reserva o pedido para publicar');
select throws_ok($$select * from public.platform_listing_post_claim((select id from post))$$,
  'P0002', null, 'não publica duas vezes ao mesmo tempo');
select lives_ok($$select public.platform_listing_post_result((select id from post),
                  '17900000000000001', 'https://www.instagram.com/p/ABC123/', null)$$, 'resultado da publicação registrado');

select pg_temp.login('00000000-0000-0000-0000-0000000024a1');
select is((select status::text || '|' || caption || '|' || permalink from public.listing_posts where listing_id = '00000000-0000-0000-0000-0000000024c1'),
  'publicada|Legenda revisada pela plataforma|https://www.instagram.com/p/ABC123/', 'locadora vê a publicação e o link');

-- Novo pedido, cancelado pela locadora.
select lives_ok($$select public.listing_post_request('00000000-0000-0000-0000-0000000024c1',
                  '00000000-0000-0000-0000-0000000024e1/anuncios/00000000-0000-0000-0000-0000000024ac.jpg', 'Segunda publicação do anúncio')$$,
  'depois de publicado, pode pedir de novo');
select lives_ok($$select public.listing_post_cancel((select id from public.listing_posts where listing_id = '00000000-0000-0000-0000-0000000024c1' and status = 'pendente'))$$,
  'locadora cancela o pedido pendente');

select * from finish();
rollback;
