-- Pix copia e cola nas mensagens e cobrança automática de parcela vencida.
begin;
create extension if not exists pgtap with schema extensions;
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select plan(41);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000022a1', 'admin22@teste.local',    '{"role":"admin","tenant_id":"00000000-0000-4000-a000-000000000001"}',    '{"full_name":"Admin Cobrança"}'),
  ('00000000-0000-0000-0000-0000000022a3', 'operador22@teste.local', '{"role":"operador","tenant_id":"00000000-0000-4000-a000-000000000001"}', '{"full_name":"Operador Cobrança"}');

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

-- Locadora com Pix (CNPJ), multa 10% e juros 1% a.m., sem carência.
update public.company_settings
   set pix_key_type = 'cnpj', pix_key = '41.221.432/0001-00', bank_holder_name = 'Vetta Locações', address_city = 'Brasília', grace_days = 0
 where id = 1;

insert into public.drivers (id, full_name, cpf, birth_date, mobile_phone, whatsapp, cnh_number, cnh_category, cnh_expiry_date, status) values
  ('00000000-0000-0000-0000-0000000022d1', 'Júlio Cobrança Teste', '11144477735', '1990-01-01', '+5561900000221', '+5561990000222', '90000000221', 'B', private.today_br() + 365, 'ativo');
insert into public.vehicles (id, brand, model, manufacture_year, model_year, color, plate, renavam, fuel, odometer_km) values
  ('00000000-0000-0000-0000-0000000022e1', 'Fiat', 'Argo', 2024, 2024, 'Branco', 'PIX2A22', '27182818286', 'flex', 10000);

-- Semanal de 4 parcelas de 1.000: vencimentos hoje-14, hoje-7, hoje e hoje+7.
select pg_temp.login('00000000-0000-0000-0000-0000000022a1');
insert into public.rentals (id, driver_id, vehicle_id, start_date, expected_end_date, first_due_date, billing_period,
                            rent_amount, late_fine_percent, late_interest_percent)
values ('00000000-0000-0000-0000-0000000022f1', '00000000-0000-0000-0000-0000000022d1', '00000000-0000-0000-0000-0000000022e1',
        private.today_br() - 21, private.today_br() + 6, private.today_br() - 14, 'semanal', 1000, 10, 1);
select is(public.rental_activate('00000000-0000-0000-0000-0000000022f1', 10000), 4, 'locação ativada com 4 parcelas');
select pg_temp.logout();

create or replace function pg_temp.rec(n int) returns uuid language sql as $$
  select id from public.receivables where rental_id = '00000000-0000-0000-0000-0000000022f1' and kind = 'aluguel' and installment_number = n
$$;
create temp table ref as select 'LOC-' || lpad(number::text, 6, '0') as loc from public.rentals where id = '00000000-0000-0000-0000-0000000022f1';
grant select on ref to anon, authenticated, service_role;
create or replace function pg_temp.loc() returns text language sql as $$ select loc from ref $$;

-- -----------------------------------------------------------------------------
-- BR Code (Pix copia e cola estático)
-- -----------------------------------------------------------------------------
select is(private.pix_crc16('00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304'),
  '1D3D', 'CRC16 confere com o exemplo do Banco Central');
select is(private.pix_brcode('cnpj', '41.221.432/0001-00', 'Vetta Locações', 'Brasília', 1200, 'RT000001P0001'),
  '00020126360014br.gov.bcb.pix01144122143200010052040000530398654071200.005802BR5914VETTA LOCACOES6008BRASILIA62170513RT000001P000163044750',
  'BR Code com chave CNPJ, valor, nome e cidade sem acento e identificador');
select is(private.pix_key_normalized('telefone', '(61) 99636-6666'), '+5561996366666', 'telefone vira +55 com DDD');
select is(private.pix_key_normalized('email', ' Financeiro@Vetta.com '), 'financeiro@vetta.com', 'e-mail em minúsculas');
select ok(private.pix_brcode('cnpj', '41221432000100', 'X', 'Y', null, null) not like '%5406%' and
          private.pix_brcode('cnpj', '41221432000100', 'X', 'Y', null, null) like '%0503***6304%', 'sem valor: sem campo 54 e txid ***');
select is(private.pix_brcode('cpf', '', 'X', 'Y', 10, null), null, 'sem chave não há código');

-- -----------------------------------------------------------------------------
-- Campos dos modelos
-- -----------------------------------------------------------------------------
select is((select v ->> 'parcela.numero' || '|' || (v ->> 'parcela.valor') || '|' || (v ->> 'parcela.vencimento') || '|' || (v ->> 'parcela.valor_atualizado')
             from private.message_values('00000000-0000-0000-0000-0000000022d1', pg_temp.rec(2)) v),
  '2|R$ 1.000,00|' || to_char(private.today_br() - 7, 'DD/MM/YYYY') || '|R$ 1.102,33',
  'parcela vencida: valor, vencimento e valor atualizado (multa 10% + juros 1% a.m. por 7 dias)');
select ok((select (v ->> 'pix.copia_cola') like '000201%54071102.33%RT' || lpad(substr(pg_temp.loc(), 5), 6, '0') || 'P0002%'
             from private.message_values('00000000-0000-0000-0000-0000000022d1', pg_temp.rec(2)) v),
  'Pix da parcela vencida com o valor atualizado e a referência da parcela');
select is((select v ->> 'parcela.numero' || '|' || (v ->> 'parcela.valor_atualizado') || '|' || ((v ->> 'pix.copia_cola') like '%54071000.00%')::text
             from private.message_values('00000000-0000-0000-0000-0000000022d1') v),
  '3|R$ 1.000,00|true', 'sem parcela informada: a próxima em aberto e o Pix pelo valor dela');
update public.company_settings set grace_days = 10 where id = 1;
select is((select v ->> 'parcela.valor_atualizado' from private.message_values('00000000-0000-0000-0000-0000000022d1', pg_temp.rec(2)) v),
  'R$ 1.000,00', 'dentro da carência o valor atualizado é o valor em aberto');
update public.company_settings set grace_days = 0 where id = 1;

-- -----------------------------------------------------------------------------
-- Modelos com Pix e disparo comum
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000022a1');
insert into public.message_templates (id, label, meta_name, body, variables) values
  ('00000000-0000-0000-0000-0000000022c1', 'Parcela vencida', 'lembrete_de_parcela_vencida',
   'Prezado(a) motorista {{1}}, sua parcela nº {{2}}, de {{3}}, venceu em {{4}}. Valor atualizado: {{5}}. Pix: {{6}}. Obrigado.',
   '["motorista.primeiro_nome","parcela.numero","parcela.valor","parcela.vencimento","parcela.valor_atualizado","pix.copia_cola"]'),
  ('00000000-0000-0000-0000-0000000022c2', 'Semanal com Pix', 'lembrete_semanal_pix',
   'Olá, {{1}}! Vence em {{2}} o valor de {{3}}. Pix: {{4}}. Obrigado.',
   '["motorista.primeiro_nome","parcela.proximo_vencimento","parcela.proximo_valor","pix.copia_cola"]'),
  ('00000000-0000-0000-0000-0000000022c3', 'Com texto livre', 'cobranca_livre', 'Olá, {{1}}! {{2}}', '["motorista.primeiro_nome","livre"]');
select is((select string_agg(pix_button::text, ',' order by meta_name) from public.message_templates where id::text like '%22c_'),
  'false,true,true', 'modelo com o campo Pix ganha o botão "Copiar código Pix"');

select lives_ok($$select public.message_dispatch_create('Semanal Pix', '00000000-0000-0000-0000-0000000022c2', '{}', 'motoristas',
    array['00000000-0000-0000-0000-0000000022d1']::uuid[], 'unica', now())$$, 'disparo comum com o modelo do Pix');
select is((select p.amount::text || '|' || p.label || '|' || p.company || '|' || (p.code = m.params ->> 3)::text
             from public.messages m join public.message_dispatches ds on ds.id = m.dispatch_id join public.message_pix p on p.message_id = m.id
            where ds.title = 'Semanal Pix'),
  '1000.00|Parcela nº 3 · ' || pg_temp.loc() || '|Frota Exemplo (DEMO)|true', 'mensagem guarda o Pix do botão (próxima parcela)');

-- -----------------------------------------------------------------------------
-- Configuração da cobrança automática
-- -----------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000022a3');
select throws_ok($$select public.message_automation_save('parcela_vencida', '00000000-0000-0000-0000-0000000022c1', 10, true)$$,
  '42501', null, 'operador não configura a cobrança automática');
select throws_ok($$insert into public.message_automations (kind, template_id, hours_after) values ('parcela_vencida', '00000000-0000-0000-0000-0000000022c1', 1)$$,
  '42501', null, 'equipe não grava a tabela diretamente');
select pg_temp.login('00000000-0000-0000-0000-0000000022a1');
select throws_ok($$select public.message_automation_save('parcela_vencida', '00000000-0000-0000-0000-0000000022c3', 10, true)$$,
  '22023', null, 'modelo com texto livre é recusado');
select throws_ok($$select public.message_automation_save('parcela_vencida', '00000000-0000-0000-0000-0000000022c1', 721, true)$$,
  '22023', null, 'horas fora de 0 a 720 são recusadas');
select lives_ok($$select public.message_automation_save('parcela_vencida', '00000000-0000-0000-0000-0000000022c1', 200, true)$$,
  'gerente/admin liga a cobrança (200 h)');
select ok((select active and activated_at is not null and hours_after = 200 from public.message_automations where kind = 'parcela_vencida'),
  'ligada com a data de ativação');

-- -----------------------------------------------------------------------------
-- Agendador
-- -----------------------------------------------------------------------------
create or replace function pg_temp.sent(n int) returns int language sql as $$
  select count(*)::int from public.messages where receivable_id = pg_temp.rec(n) and automation = 'parcela_vencida'
$$;
select pg_temp.logout();
select lives_ok('select private.overdue_reminders_run()', 'rodada com 200 h');
select is(pg_temp.sent(2), 0, 'antes das horas configuradas não envia (vencida há 7 dias, 200 h ainda não passaram)');

select pg_temp.login('00000000-0000-0000-0000-0000000022a1');
select public.message_automation_save('parcela_vencida', '00000000-0000-0000-0000-0000000022c1', 10, true);
select pg_temp.logout();
select lives_ok('select private.messaging_tick()', 'agendador (pg_cron) com 10 h');
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false); -- o agendador limpa a locadora da transação
select is(pg_temp.sent(2), 1, 'parcela vencida e não paga recebe a cobrança');
select is(pg_temp.sent(1) + pg_temp.sent(3) + pg_temp.sent(4), 0,
  'vencida antes da janela de 7 dias da ativação, que vence hoje e futuras não recebem');
select is((select m.status::text || '|' || m.body || '|' || p.amount::text
             from public.messages m join public.message_pix p on p.message_id = m.id
            where m.receivable_id = pg_temp.rec(2) and m.automation = 'parcela_vencida'),
  'pendente|Prezado(a) motorista Júlio, sua parcela nº 2, de R$ 1.000,00, venceu em ' || to_char(private.today_br() - 7, 'DD/MM/YYYY')
    || '. Valor atualizado: R$ 1.102,33. Pix: ' || (select v ->> 'pix.copia_cola' from private.message_values('00000000-0000-0000-0000-0000000022d1', pg_temp.rec(2)) v)
    || '. Obrigado.|1102.33',
  'texto com valor atualizado e Pix copia e cola; botão com o mesmo valor');
select lives_ok('select private.overdue_reminders_run()', 'nova rodada');
select is(pg_temp.sent(2), 1, 'uma cobrança por parcela');

-- Parcela paga não é cobrada (janela ampliada para incluir a 1ª, que é quitada antes).
select pg_temp.login('00000000-0000-0000-0000-0000000022a1');
select public.receivable_pay(pg_temp.rec(1), private.today_br(), 1000, 'pix');
select pg_temp.logout();
update public.message_automations set activated_at = now() - interval '30 days' where kind = 'parcela_vencida';
select private.overdue_reminders_run();
select is(pg_temp.sent(1), 0, 'parcela paga não recebe cobrança');

-- -----------------------------------------------------------------------------
-- Envio (servidor), página pública e reenvio
-- -----------------------------------------------------------------------------
create temp table cobr as
  select id from public.messages where receivable_id = pg_temp.rec(2) and automation = 'parcela_vencida';
grant select on cobr to anon, authenticated, service_role;
select pg_temp.as_service();
select is((select url_param from public.messaging_claim(200) c where c.id = (select id from cobr)), (select id::text from cobr),
  'a fila entrega o id da mensagem para o botão do Pix');
select lives_ok($$select public.messaging_result((select id from cobr), null, 'Falha de teste')$$, 'envio falhou');

select pg_temp.logout();
set local role anon;
select is((select amount::text || '|' || label from public.pix_link((select id from cobr))), '1102.33|Parcela nº 2 · ' || pg_temp.loc(),
  'página pública lê o Pix da mensagem');
select throws_ok('select * from public.message_pix', '42501', null, 'anônimo não lê a tabela do Pix');
reset role;
update public.message_pix set expires_at = now() - interval '1 second' where message_id = (select id from cobr);
set local role anon;
select is((select count(*)::int from public.pix_link((select id from cobr))), 0, 'link expirado não mostra nada');
reset role;

select pg_temp.login('00000000-0000-0000-0000-0000000022a3');
select lives_ok($$select public.message_retry((select id from cobr))$$, 'reenvio da cobrança');
select is((select count(*)::int from public.messages m join public.message_pix p on p.message_id = m.id
            where m.receivable_id = pg_temp.rec(2) and m.status = 'pendente' and m.automation is null and p.expires_at > now()), 1,
  'reenvio monta a mensagem de novo, com o Pix válido');
select pg_temp.logout();
update public.messages set status = 'falhou', failed_at = now(), error = 'x' where receivable_id = pg_temp.rec(2) and automation is null;
select pg_temp.login('00000000-0000-0000-0000-0000000022a1');
select public.receivable_pay(pg_temp.rec(2), private.today_br(), 1102.33, 'pix', null, null, 100, 2.33);
select pg_temp.login('00000000-0000-0000-0000-0000000022a3');
select throws_ok($$select public.message_retry((select id from cobr))$$, 'P0001', 'A parcela desta cobrança não está mais em aberto.',
  'parcela já paga: a cobrança não é reenviada');

-- Sem chave Pix a mensagem não sai (registrada com o motivo).
select pg_temp.logout();
update public.company_settings set pix_key_type = null, pix_key = null where id = 1;
create temp table nopix as
  select private.message_enqueue('00000000-0000-0000-0000-0000000022c1', '00000000-0000-0000-0000-0000000022d1', '{}', pg_temp.rec(3), null, null, null) as id;
select is((select status::text || '|' || error from public.messages where id = (select id from nopix)),
  'falhou|A locadora não tem chave Pix cadastrada (Configurações > Empresa).', 'sem chave Pix a cobrança não é enviada');

-- -----------------------------------------------------------------------------
-- Isolamento entre locadoras
-- -----------------------------------------------------------------------------
update public.message_pix set expires_at = now() + interval '1 day' where message_id = (select id from cobr);
select public.tenant_signup('Locadora Pix B', 'dono22@teste.local', repeat('b', 64));
select set_config('app.tenant_id', '', false);
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000022b1', 'dono22@teste.local',
   json_build_object('role', 'admin', 'tenant_id', (select id from public.tenants where owner_email = 'dono22@teste.local'))::jsonb, '{"full_name":"Dono B"}');
select pg_temp.login('00000000-0000-0000-0000-0000000022b1');
select is((select count(*)::int from public.message_automations) + (select count(*)::int from public.message_pix), 0,
  'outra locadora não vê a cobrança automática nem os Pix');
select is((select count(*)::int from public.pix_link((select id from cobr))), 0, 'nem pelo link, logada em outra locadora');
select pg_temp.logout();
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);
select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname in ('message_automations', 'message_pix')), 'RLS ligado nas tabelas novas');

select * from finish();
rollback;
