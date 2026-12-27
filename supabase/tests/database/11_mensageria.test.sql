-- Mensageria: modelos, disparos (agora, agendado, recorrente), fila, webhook, opt-out e segurança.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(47);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000b0a1', 'admin11@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Mensagens"}'),
  ('00000000-0000-0000-0000-00000000b0a3', 'operador11@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Mensagens"}');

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
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;

-- Motoristas: D1 com WhatsApp e parcela vencida; D2 sem WhatsApp próprio (usa o celular); D3 bloqueado; D4 pediu para sair.
insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, whatsapp, cnh_number, cnh_category, cnh_expiry_date, status, status_reason) values
  ('00000000-0000-0000-0000-00000000b0d1', 'Ana Mensagem Silva', '52998224725', '1990-01-01', '+5511900000111', '+5511987650111', '90000000111', 'B', private.today_br() + 365, 'ativo', null),
  ('00000000-0000-0000-0000-00000000b0d2', 'Bruno Mensagem',     '16180339805', '1990-01-01', '+5511900000112', null,             '90000000112', 'B', private.today_br() + 365, 'ativo', null),
  ('00000000-0000-0000-0000-00000000b0d3', 'Caio Bloqueado',     '14142135651', '1990-01-01', '+5511900000113', null,             '90000000113', 'B', private.today_br() + 365, 'bloqueado', 'Teste de bloqueio'),
  ('00000000-0000-0000-0000-00000000b0d4', 'Duda Saiu',          '29537914852', '1990-01-01', '+5511900000114', null,             '90000000114', 'B', private.today_br() + 365, 'ativo', null);
update public.drivers set whatsapp_opt_out_at = now() where id = '00000000-0000-0000-0000-00000000b0d4';

-- -----------------------------------------------------------------------------
-- Estrutura e segurança
-- -----------------------------------------------------------------------------
select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname in ('message_templates', 'message_dispatches', 'messages')),
  'RLS ligado nas tabelas de mensageria');
set local role anon;
select throws_ok('select * from public.messages', '42501', null, 'anônimo não lê mensagens');
select throws_ok($$select public.messaging_webhook_inbound('5511987650111', 'x', 'oi', now())$$, '42501', null, 'anônimo não grava pelo webhook');
reset role;
select ok(not has_function_privilege('authenticated', 'public.messaging_claim(integer, uuid)', 'execute'), 'equipe não reserva a fila (só o servidor)');
select ok(not has_function_privilege('authenticated', 'public.messaging_set_dispatcher(text, text)', 'execute'), 'equipe não altera o processador');

-- -----------------------------------------------------------------------------
-- Modelos
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000b0a3');
select throws_ok($$insert into public.message_templates (label, meta_name, body, variables) values ('Teste', 'teste', 'Olá', '[]')$$,
  '42501', null, 'operador não cadastra modelo');
select pg_temp.login('00000000-0000-0000-0000-00000000b0a1');
select throws_ok($$insert into public.message_templates (label, meta_name, body, variables) values ('Teste', 'teste', 'Olá {{1}} e {{3}}', '["motorista.nome","livre"]')$$,
  '23514', null, 'variáveis fora de sequência são recusadas');
select throws_ok($$insert into public.message_templates (label, meta_name, body, variables) values ('Teste', 'teste', 'Olá {{1}}', '[]')$$,
  '23514', null, 'cada variável precisa de origem');
select throws_ok($$insert into public.message_templates (label, meta_name, body, variables) values ('Teste', 'teste', 'Olá {{1}}', '["motorista.cpf"]')$$,
  '23514', null, 'origem fora da lista é recusada');
select throws_ok($$insert into public.message_templates (label, meta_name, body, variables) values ('Teste', 'Nome Ruim', 'Olá', '[]')$$,
  '23514', null, 'nome do modelo na Meta: minúsculas, números e _');
insert into public.message_templates (id, label, meta_name, body, variables) values
  ('00000000-0000-0000-0000-00000000b0c1', 'Lembrete de pagamento', 'lembrete_pagamento',
   'Olá, {{1}}! Sua parcela vence em {{2}}. {{3}}', '["motorista.primeiro_nome","parcela.proximo_vencimento","livre"]');
select is((select count(*)::int from public.message_templates where meta_name = 'lembrete_pagamento'), 1, 'admin cadastra modelo válido');

-- -----------------------------------------------------------------------------
-- Disparos
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000b0a3');
select throws_ok($$select public.message_dispatch_create('Grupo', '00000000-0000-0000-0000-00000000b0c1', '{"3":"Obrigado"}', 'ativos', '{}', 'unica', now())$$,
  '42501', null, 'operador não dispara para grupos');
select throws_ok($$select public.message_dispatch_create('Vários', '00000000-0000-0000-0000-00000000b0c1', '{"3":"Obrigado"}', 'motoristas',
    array['00000000-0000-0000-0000-00000000b0d1','00000000-0000-0000-0000-00000000b0d2']::uuid[], 'unica', now())$$,
  '42501', null, 'operador não dispara para vários motoristas');
select throws_ok($$select public.message_dispatch_create('Sem texto', '00000000-0000-0000-0000-00000000b0c1', '{}', 'motoristas',
    array['00000000-0000-0000-0000-00000000b0d1']::uuid[], 'unica', now())$$,
  '22023', null, 'variável livre precisa de texto');
select throws_ok($$select public.message_dispatch_create('Passado', '00000000-0000-0000-0000-00000000b0c1', '{"3":"Obrigado"}', 'motoristas',
    array['00000000-0000-0000-0000-00000000b0d1']::uuid[], 'unica', now() - interval '1 day')$$,
  '22023', null, 'data no passado é recusada');
select lives_ok($$select public.message_dispatch_create('Agora', '00000000-0000-0000-0000-00000000b0c1', '{"3":"Obrigado!"}', 'motoristas',
    array['00000000-0000-0000-0000-00000000b0d1']::uuid[], 'unica', now())$$,
  'operador envia agora para um motorista');
select is((select status::text || '|' || phone || '|' || body from public.messages where driver_id = '00000000-0000-0000-0000-00000000b0d1'),
  'pendente|+5511987650111|Olá, Ana! Sua parcela vence em —. Obrigado!', 'mensagem na fila com o texto preenchido e o WhatsApp do motorista');
select is((select status::text || '|' || runs_count || '|' || (next_run_at is null)::text from public.message_dispatches where title = 'Agora'),
  'concluida|1|true', 'envio único fica concluído');

select pg_temp.login('00000000-0000-0000-0000-00000000b0a1');
select lives_ok($$select public.message_dispatch_create('Todos', '00000000-0000-0000-0000-00000000b0c1', '{"3":"Até logo"}', 'motoristas',
    array['00000000-0000-0000-0000-00000000b0d2','00000000-0000-0000-0000-00000000b0d3','00000000-0000-0000-0000-00000000b0d4']::uuid[], 'unica', now())$$,
  'admin envia para vários motoristas');
select is((select phone from public.messages m join public.message_dispatches ds on ds.id = m.dispatch_id
            where ds.title = 'Todos' and m.driver_id = '00000000-0000-0000-0000-00000000b0d2'), '+5511900000112', 'sem WhatsApp, usa o celular');
select is((select error from public.messages m join public.message_dispatches ds on ds.id = m.dispatch_id
            where ds.title = 'Todos' and m.driver_id = '00000000-0000-0000-0000-00000000b0d3'), 'Motorista bloqueado.', 'bloqueado não recebe (registrado)');
select is((select m.status::text from public.messages m join public.message_dispatches ds on ds.id = m.dispatch_id
            where ds.title = 'Todos' and m.driver_id = '00000000-0000-0000-0000-00000000b0d4'), 'falhou', 'quem pediu para sair não recebe');

-- Agendado e recorrente
select lives_ok($$select public.message_dispatch_create('Semanal', '00000000-0000-0000-0000-00000000b0c1', '{"3":"Bom dia"}', 'ativos', '{}',
    'semanal', now() + interval '2 days', (private.today_br() + 60))$$,
  'admin agenda disparo semanal para os ativos');
select is((select count(*)::int from public.messages m join public.message_dispatches ds on ds.id = m.dispatch_id where ds.title = 'Semanal'), 0,
  'agendado não gera mensagens antes da hora');
select ok((select next_run_at > now() + interval '1 day' from public.message_dispatches where title = 'Semanal'), 'próxima execução marcada');

select pg_temp.logout();
select is(private.dispatch_next_run('2027-01-31 12:00-03', 'mensal', '2027-02-01 00:00-03'), '2027-02-28 12:00-03'::timestamptz,
  'mensal no dia 31: fevereiro vai para o último dia');
select is(private.dispatch_next_run('2027-01-31 12:00-03', 'mensal', '2027-03-01 00:00-03'), '2027-03-31 12:00-03'::timestamptz,
  'e volta ao dia 31 em março');
select is(private.dispatch_next_run('2027-01-04 09:00-03', 'semanal', '2027-01-20 10:00-03'), '2027-01-25 09:00-03'::timestamptz,
  'semanal mantém o dia da semana e o horário');
select is(private.dispatch_next_run('2027-01-04 09:00-03', 'diaria', '2027-01-04 09:00-03'), '2027-01-05 09:00-03'::timestamptz, 'diária: dia seguinte');

-- Execução vencida pelo pg_cron
select pg_temp.logout();
update public.message_dispatches set next_run_at = now() - interval '1 minute' where title = 'Semanal';
select lives_ok('select private.messaging_tick()', 'execução do pg_cron');
select ok((select count(*) from public.messages m join public.message_dispatches ds on ds.id = m.dispatch_id where ds.title = 'Semanal') >= 3,
  'execução gera uma mensagem por motorista ativo');
select ok((select status = 'ativa' and runs_count = 1 and next_run_at > now() from public.message_dispatches where title = 'Semanal'),
  'recorrente segue ativo com a próxima data');

select pg_temp.login('00000000-0000-0000-0000-00000000b0a3');
select throws_ok($$select public.message_dispatch_set_status((select id from public.message_dispatches where title = 'Semanal'), 'cancelada')$$,
  '42501', null, 'operador não cancela disparo de outra pessoa');
select pg_temp.login('00000000-0000-0000-0000-00000000b0a1');
select lives_ok($$select public.message_dispatch_set_status((select id from public.message_dispatches where title = 'Semanal'), 'cancelada')$$,
  'admin cancela o disparo');
select is((select count(*)::int from public.messages m join public.message_dispatches ds on ds.id = m.dispatch_id
            where ds.title = 'Semanal' and m.status = 'pendente'), 0, 'cancelar cancela as mensagens ainda na fila');

-- -----------------------------------------------------------------------------
-- Fila e webhook (servidor)
-- -----------------------------------------------------------------------------
select pg_temp.as_service();
select is((select count(*)::int from public.messaging_claim(10)), 2, 'servidor reserva as pendentes (Ana e Bruno)');
select lives_ok($$select public.messaging_result(m.id, 'wamid.ANA', null) from public.messages m
                   where m.driver_id = '00000000-0000-0000-0000-00000000b0d1' and m.status = 'enviando'$$, 'resultado com id da Meta');
select lives_ok($$select public.messaging_result(m.id, null, 'Número inválido') from public.messages m
                   where m.driver_id = '00000000-0000-0000-0000-00000000b0d2' and m.status = 'enviando'$$, 'resultado com erro');
select is((select status::text from public.messages where provider_message_id = 'wamid.ANA'), 'enviada', 'mensagem enviada');
select public.messaging_webhook_status('wamid.ANA', 'read', now(), null);
select public.messaging_webhook_status('wamid.ANA', 'delivered', now(), null);
select is((select status::text || '|' || (read_at is not null)::text from public.messages where provider_message_id = 'wamid.ANA'), 'lida|true',
  'lida não regride para entregue');

-- Resposta (número sem o 9º dígito, como a Meta às vezes envia) e janela de 24 h
select ok(public.messaging_webhook_inbound('551187650111', 'wamid.IN1', 'Oi, recebi', now()) is not null, 'resposta recebida');
select is((select driver_id from public.messages where provider_message_id = 'wamid.IN1'), '00000000-0000-0000-0000-00000000b0d1'::uuid,
  'resposta vinculada ao motorista (com ou sem o 9º dígito)');
select is(public.messaging_webhook_inbound('551187650111', 'wamid.IN1', 'Oi, recebi', now()), null, 'webhook repetido não duplica');

select pg_temp.login('00000000-0000-0000-0000-00000000b0a3');
select ok(public.message_window_open('00000000-0000-0000-0000-00000000b0d1'), 'janela de 24 h aberta após a resposta');
select lives_ok($$select public.message_send_text('00000000-0000-0000-0000-00000000b0d1', 'Combinado, obrigado!')$$, 'texto livre dentro da janela');
select throws_ok($$select public.message_send_text('00000000-0000-0000-0000-00000000b0d2', 'Olá')$$, 'P0001', null,
  'texto livre fora da janela é recusado');

select pg_temp.as_service();
select public.messaging_webhook_inbound('5511987650111', 'wamid.IN2', '  SAIR ', now());
select ok((select whatsapp_opt_out_at is not null from public.drivers where id = '00000000-0000-0000-0000-00000000b0d1'),
  'resposta SAIR registra o pedido para não receber');

select pg_temp.logout();
select * from finish();
rollback;
