begin;
create extension if not exists pgtap with schema extensions;
select plan(14);
select is((select public from storage.buckets where id = 'trial-materials'), false, 'manual em bucket privado');
select ok(not has_function_privilege('authenticated', 'public.platform_manual_claim(uuid,integer)', 'EXECUTE'), 'clientes não acessam fila');
select ok(not has_function_privilege('anon', 'public.platform_manual_enqueue(uuid)', 'EXECUTE'), 'visitante não enfileira');
select ok(not has_function_privilege('authenticated', 'public.platform_manual_finish(uuid,uuid,text,text,boolean)', 'EXECUTE'), 'cliente não confirma envio');
select ok(has_function_privilege('service_role', 'public.platform_manual_claim(uuid,integer)', 'EXECUTE'), 'servidor autorizado');

create temp table trial_test as select public.tenant_signup('Manual teste', 'manual20@teste.local', repeat('a',64)) as id;
select is((select count(*) from private.trial_manual_deliveries where tenant_id=(select id from trial_test)), 0::bigint, 'locadora sem dono não gera envio');
insert into auth.users (id,email,raw_app_meta_data,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000020b1','manual20@teste.local',
  jsonb_build_object('role','admin','tenant_id',(select id from trial_test)), '{"full_name":"Manual Teste"}');
select is((select count(*) from private.trial_manual_deliveries where tenant_id=(select id from trial_test)), 1::bigint, 'ativação gera um único envio');
select public.platform_manual_enqueue((select id from trial_test));
select is((select count(*) from private.trial_manual_deliveries where tenant_id=(select id from trial_test)), 1::bigint, 'reexecução não duplica');

create temp table claim1 as select public.platform_manual_claim((select id from trial_test),1) as j;
select is((select count(*) from claim1), 1::bigint, 'claim imediato');
select is((select count(*) from public.platform_manual_claim((select id from trial_test),1)), 0::bigint, 'segundo worker não reivindica o mesmo item');
select is(public.platform_manual_finish((select id from trial_test), gen_random_uuid(), 'wrong', '', false), false, 'token incorreto não confirma envio');
select is(public.platform_manual_finish((select id from trial_test), (select (j->>'claim_token')::uuid from claim1), '', 'resend_http_429', true), true, 'falha temporária registrada');
update private.trial_manual_deliveries set next_attempt_at=now()-interval '1 second' where tenant_id=(select id from trial_test);
create temp table claim2 as select public.platform_manual_claim((select id from trial_test),1) as j;
select is(public.platform_manual_finish((select id from trial_test), (select (j->>'claim_token')::uuid from claim2), 'resend-test-id', '', false), true, 'envio confirmado');
select is((select count(*) from public.platform_manual_claim((select id from trial_test),1)), 0::bigint, 'manual aceito não é enviado novamente');
select * from finish();
rollback;
