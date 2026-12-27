-- Testes dos contratos (Fase 5): modelos versionados, geração, envio, assinatura, cancelamento,
-- integração com a locação e segurança.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(56);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000005a1', 'admin5@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Contratos"}'),
  ('00000000-0000-0000-0000-0000000005a2', 'gerente5@teste.local',  '{"role":"gerente","tenant_id":"00000000-0000-4000-a000-000000000001"}',  '{"full_name":"Gerente Contratos"}'),
  ('00000000-0000-0000-0000-0000000005a3', 'operador5@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Contratos"}');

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
  ('00000000-0000-0000-0000-0000000005d1', 'Motorista Contrato', '16180339805', '1990-01-01', '+5511900000051', '90000000051', 'B', private.today_br() + 365, 'ativo'),
  ('00000000-0000-0000-0000-0000000005d2', 'Motorista Dois',     '14142135651', '1991-01-01', '+5511900000052', '90000000052', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-0000000005e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'CTR5A01', '16180339881', 'flex', 1000),
  ('00000000-0000-0000-0000-0000000005e2', 'Fiat', 'Mobi', 2024, 2024, 'Preto',  'CTR5A02', '14142135623', 'flex', 2000);

-- Locação R1 (será assinada e ativada) e R2 (cancelada com o contrato)
select pg_temp.login('00000000-0000-0000-0000-0000000005a3');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period, rent_amount)
values
  ('00000000-0000-0000-0000-0000000005f1', '00000000-0000-0000-0000-0000000005d1', '00000000-0000-0000-0000-0000000005e1',
   private.today_br(), private.today_br() + 27, private.today_br() + 7, 'semanal', 700),
  ('00000000-0000-0000-0000-0000000005f2', '00000000-0000-0000-0000-0000000005d2', '00000000-0000-0000-0000-0000000005e2',
   private.today_br(), private.today_br() + 27, private.today_br() + 7, 'semanal', 650);

-- Arquivos no bucket (o servidor da aplicação faz o upload antes de registrar)
select pg_temp.logout();
insert into storage.objects (bucket_id, name) values
  ('contracts', '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000501/original.pdf'),
  ('contracts', '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000502/original.pdf'),
  ('contracts', '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000502/assinado-1.pdf'),
  ('contracts', '00000000-0000-0000-0000-0000000005f2/00000000-0000-0000-0000-000000000511/original.pdf');

create or replace function pg_temp.tpl() returns uuid language sql as $$
  select id from public.contract_templates where is_current and kind = 'locacao'
$$;
create or replace function pg_temp.rstatus(p uuid) returns text language sql as $$
  select status::text from public.rentals where id = p
$$;
create or replace function pg_temp.cstatus(p uuid) returns text language sql as $$
  select status::text from public.contracts where rental_id = p
$$;

-- -----------------------------------------------------------------------------
-- Estrutura e segurança
-- -----------------------------------------------------------------------------
select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname in ('contract_templates', 'contracts', 'contract_versions', 'contract_documents', 'whatsapp_messages')),
  'RLS ligado em todas as tabelas de contratos');
select ok(private.rental_is_open('contrato_assinado'), 'contrato assinado ocupa veículo e motorista');

set local role anon;
select throws_ok('select * from public.contracts', '42501', null, 'anon não lê contratos');
select throws_ok('select * from public.contract_templates', '42501', null, 'anon não lê modelos');
select throws_ok($$select public.contract_cancel('00000000-0000-0000-0000-000000000501', 'teste')$$, '42501', null, 'anon não executa RPC de contrato');
reset role;

-- -----------------------------------------------------------------------------
-- Modelos
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000005a3');
select is((select count(*)::int from public.contract_templates where published_at is not null and version = 1), 1,
  'modelo v1 publicado (histórico desde os modelos de locação e locação + compra)');
select is((select jsonb_array_length(clauses) from public.contract_templates where version = 1), 26, 'modelo v1 tem 26 cláusulas');
select is((select legal_reviewed from public.contract_templates where version = 1), false, 'modelo v1 marcado como pendente de revisão jurídica');
select throws_ok($$insert into public.contract_templates (name, clauses) values ('Operador', '[{"title":"Objeto","text":"Texto da cláusula."}]')$$,
  '42501', null, 'operador não cria modelo');
select throws_ok(format($$select public.contract_template_publish(%L)$$, pg_temp.tpl()), '42501', null, 'operador não publica modelo');

select pg_temp.login('00000000-0000-0000-0000-0000000005a1');
select throws_ok($$update public.contract_templates set name = 'Alterado' where version = 1$$, 'P0001', null, 'modelo publicado é imutável');
-- Rascunhos criados por migrations posteriores (ex.: modelo para locador PF) não interferem neste teste.
select pg_temp.logout();
delete from public.contract_templates where published_at is null;
select pg_temp.login('00000000-0000-0000-0000-0000000005a1');
select lives_ok(format($$select public.contract_template_new_draft(%L)$$, pg_temp.tpl()), 'admin cria rascunho a partir do atual');
select throws_ok(format($$select public.contract_template_new_draft(%L)$$, pg_temp.tpl()), 'P0001', null, 'só um rascunho por vez');
select throws_ok($$update public.contract_templates set clauses = '[]' where published_at is null$$, '23514', null, 'rascunho precisa de cláusulas');
select throws_ok($$update public.contract_templates set clauses = '[{"title":"X"}]' where published_at is null$$, '23514', null, 'cláusula sem texto é recusada');
select throws_ok($$update public.contract_templates set is_current = true where published_at is null$$, 'P0001', null, 'publicação só pela ação própria');
select lives_ok($$update public.contract_templates set clauses = clauses || '[{"title":"Cláusula extra","text":"Texto extra."}]' where published_at is null$$,
  'rascunho é editável');
select lives_ok($$delete from public.contract_templates where published_at is null$$, 'rascunho pode ser excluído');
select is((select count(*)::int from public.contract_templates where published_at is null), 0, 'restaram só os modelos publicados');

-- -----------------------------------------------------------------------------
-- Geração
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000005a3');
select throws_ok(format($$select public.contract_register_generated('00000000-0000-0000-0000-0000000005f1', '00000000-0000-0000-0000-000000000501', 1, %L,
    '{"a":1}', 'outro/caminho.pdf', repeat('a', 64), 1000)$$, pg_temp.tpl()), '22023', null, 'caminho fora do padrão é recusado');
select throws_ok(format($$select public.contract_register_generated('00000000-0000-0000-0000-0000000005f1', '00000000-0000-0000-0000-000000000599', 1, %L,
    '{"a":1}', '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000599/original.pdf', repeat('a', 64), 1000)$$, pg_temp.tpl()),
  'P0002', null, 'arquivo inexistente no Storage é recusado');
select lives_ok(format($$select public.contract_register_generated('00000000-0000-0000-0000-0000000005f1', '00000000-0000-0000-0000-000000000501', 1, %L,
    '{"a":1}', '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000501/original.pdf', repeat('a', 64), 1000)$$, pg_temp.tpl()),
  'operador gera o contrato');
select is(pg_temp.rstatus('00000000-0000-0000-0000-0000000005f1'), 'aguardando_contrato', 'locação passa a "contrato gerado"');
select is(pg_temp.cstatus('00000000-0000-0000-0000-0000000005f1'), 'gerado', 'contrato com situação gerado');
select throws_ok($$insert into public.contract_documents (version_id, kind, storage_path, sha256, size_bytes)
    values ('00000000-0000-0000-0000-000000000501', 'assinado', 'x', repeat('b', 64), 10)$$, '42501', null, 'escrita direta em documentos é bloqueada');
select throws_ok($$update public.contracts set status = 'assinado'$$, '42501', null, 'escrita direta em contratos é bloqueada');

-- -----------------------------------------------------------------------------
-- Envio
-- -----------------------------------------------------------------------------
select throws_ok($$select public.contract_register_delivery('00000000-0000-0000-0000-000000000501', 'whatsapp', '+5511900000051')$$,
  '22023', null, 'envio pelo WhatsApp exige confirmação do provedor');
select lives_ok($$select public.contract_log_whatsapp_failure('00000000-0000-0000-0000-000000000501', '+5511900000051', 'meta_cloud', 'Token inválido')$$,
  'falha do provedor fica registrada');
select is(pg_temp.cstatus('00000000-0000-0000-0000-0000000005f1'), 'gerado', 'falha não muda a situação do contrato');
select lives_ok($$select public.contract_register_delivery('00000000-0000-0000-0000-000000000501', 'whatsapp', '+5511900000051', 'meta_cloud', 'wamid.TESTE')$$,
  'envio pelo WhatsApp registrado');
select is(pg_temp.cstatus('00000000-0000-0000-0000-0000000005f1'), 'enviado_whatsapp', 'contrato enviado pelo WhatsApp (não assinado)');
select is(pg_temp.rstatus('00000000-0000-0000-0000-0000000005f1'), 'aguardando_assinatura', 'locação aguardando assinatura');
select is((select array_agg(status order by status) from public.whatsapp_messages where contract_version_id = '00000000-0000-0000-0000-000000000501'),
  array['enviado', 'falhou'], 'envios registrados (sucesso e falha)');

-- Nova versão substitui a pendente
select throws_ok(format($$select public.contract_register_generated('00000000-0000-0000-0000-0000000005f1', '00000000-0000-0000-0000-000000000502', 5, %L,
    '{"a":2}', '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000502/original.pdf', repeat('c', 64), 1200)$$, pg_temp.tpl()),
  '40001', null, 'número de versão diferente do próximo é recusado');
select is((select number from public.contracts where rental_id = '00000000-0000-0000-0000-0000000005f1'),
  (select number from public.rentals where id = '00000000-0000-0000-0000-0000000005f1'), 'contrato usa o número da locação');
select lives_ok(format($$select public.contract_register_generated('00000000-0000-0000-0000-0000000005f1', '00000000-0000-0000-0000-000000000502', 2, %L,
    '{"a":2}', '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000502/original.pdf', repeat('c', 64), 1200)$$, pg_temp.tpl()),
  'nova versão gerada');
select is((select status::text from public.contract_versions where id = '00000000-0000-0000-0000-000000000501'), 'substituido', 'versão anterior substituída');
select is((select version from public.contract_versions where id = '00000000-0000-0000-0000-000000000502'), 2, 'nova versão é a 2');
select is(pg_temp.rstatus('00000000-0000-0000-0000-0000000005f1'), 'aguardando_contrato', 'locação volta a "contrato gerado"');
select throws_ok($$select public.contract_register_delivery('00000000-0000-0000-0000-000000000501', 'manual', 'Entregue em mãos')$$,
  'P0001', null, 'versão substituída não pode ser enviada');
select lives_ok($$select public.contract_register_delivery('00000000-0000-0000-0000-000000000502', 'manual', 'Entregue em mãos')$$, 'entrega manual registrada');
select is(pg_temp.cstatus('00000000-0000-0000-0000-0000000005f1'), 'aguardando_assinatura', 'entrega manual: aguardando assinatura');

-- -----------------------------------------------------------------------------
-- Assinatura
-- -----------------------------------------------------------------------------
select throws_ok($$select public.contract_register_signed('00000000-0000-0000-0000-000000000502',
    '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000502/assinado-1.pdf', repeat('d', 64), 1500, 'assinado.pdf',
    private.today_br(), true, false)$$, '22023', null, 'registro de assinatura exige a confirmação da conferência');
select throws_ok($$select public.contract_register_signed('00000000-0000-0000-0000-000000000502',
    '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000502/assinado-1.pdf', repeat('c', 64), 1500, 'assinado.pdf',
    private.today_br(), true, true)$$, '23514', null, 'arquivo idêntico ao original não é aceito como assinado');
select throws_ok($$select public.contract_register_signed('00000000-0000-0000-0000-000000000502',
    '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000502/assinado-1.pdf', repeat('d', 64), 1500, 'assinado.pdf',
    private.today_br() + 1, true, true)$$, '22023', null, 'data de assinatura no futuro é recusada');
select lives_ok($$select public.contract_register_signed('00000000-0000-0000-0000-000000000502',
    '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000502/assinado-1.pdf', repeat('d', 64), 1500, 'assinado.pdf',
    private.today_br(), true, true)$$, 'PDF assinado registrado');
select is(pg_temp.rstatus('00000000-0000-0000-0000-0000000005f1'), 'contrato_assinado', 'locação com contrato assinado');
select throws_ok($$update public.rentals set rent_amount = 800 where id = '00000000-0000-0000-0000-0000000005f1'$$,
  'P0001', null, 'condições não mudam com contrato assinado');
select throws_ok(format($$select public.contract_register_generated('00000000-0000-0000-0000-0000000005f1', '00000000-0000-0000-0000-000000000503', 3, %L,
    '{"a":3}', '00000000-0000-0000-0000-0000000005f1/00000000-0000-0000-0000-000000000503/original.pdf', repeat('e', 64), 1200)$$, pg_temp.tpl()),
  'P0001', null, 'não gera nova versão sobre contrato assinado');

-- -----------------------------------------------------------------------------
-- Ativação com exigência de contrato assinado
-- -----------------------------------------------------------------------------
select pg_temp.logout();
update public.company_settings set require_signed_contract = true where id = 1;
select pg_temp.login('00000000-0000-0000-0000-0000000005a3');
select lives_ok(format($$select public.contract_register_generated('00000000-0000-0000-0000-0000000005f2', '00000000-0000-0000-0000-000000000511', 1, %L,
    '{"b":1}', '00000000-0000-0000-0000-0000000005f2/00000000-0000-0000-0000-000000000511/original.pdf', repeat('f', 64), 900)$$, pg_temp.tpl()),
  'contrato da segunda locação gerado');
select throws_ok($$select public.rental_activate('00000000-0000-0000-0000-0000000005f2', 2000)$$, 'P0001', null,
  'empresa exige contrato assinado para ativar');
select is(public.rental_activate('00000000-0000-0000-0000-0000000005f1', 1000), 4, 'locação com contrato assinado é ativada');

-- -----------------------------------------------------------------------------
-- Cancelamento
-- -----------------------------------------------------------------------------
select throws_ok($$select public.contract_cancel('00000000-0000-0000-0000-000000000502', 'Teste')$$, '42501', null, 'operador não cancela contrato');
select pg_temp.login('00000000-0000-0000-0000-0000000005a2');
select throws_ok($$select public.contract_cancel('00000000-0000-0000-0000-000000000502', 'Teste')$$, '42501', null,
  'gerente não cancela contrato assinado de locação ativa');
select pg_temp.login('00000000-0000-0000-0000-0000000005a2');
select lives_ok($$select public.rental_cancel('00000000-0000-0000-0000-0000000005f2', 'Desistência do motorista')$$, 'segunda locação cancelada');
select is(pg_temp.cstatus('00000000-0000-0000-0000-0000000005f2'), 'cancelado', 'contrato cancelado junto com a locação');

select pg_temp.logout();
update public.company_settings set require_signed_contract = false where id = 1;

select * from finish();
rollback;
