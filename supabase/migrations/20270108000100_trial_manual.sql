-- Entrega do manual após ativação do teste, uma vez por locadora.
-- Nenhum cadastro antigo é incluído. O PDF fica em bucket privado da plataforma.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trial-materials', 'trial-materials', false, 2097152, array['application/pdf'])
on conflict (id) do nothing;
do $$
begin
  if exists (select 1 from storage.buckets where id = 'trial-materials' and public) then
    raise exception 'O bucket trial-materials precisa estar privado.';
  end if;
end;
$$;

create policy trial_materials_private on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id <> 'trial-materials') with check (bucket_id <> 'trial-materials');

create table private.trial_manual_deliveries (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  recipient text not null check (char_length(recipient) between 3 and 254),
  state text not null default 'pending' check (state in ('pending','sending','sent','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  first_attempt_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  claim_token uuid,
  provider_id text,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.trial_manual_deliveries enable row level security;
revoke all on private.trial_manual_deliveries from public, anon, authenticated;
create index trial_manual_due_idx on private.trial_manual_deliveries(next_attempt_at)
  where state in ('pending','sending');
create trigger trial_manual_updated_at before update on private.trial_manual_deliveries
  for each row execute function private.set_updated_at();

-- O proprietário é atribuído pelo fluxo do Auth apenas após a criação do usuário.
-- Não dispara na criação de locadora sem proprietário, convite, login ou renovação.
create function private.platform_manual_enqueue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.owner_id is null and new.owner_id is not null
     and new.signup_source = 'cadastro' and new.trial_ends_at > now()
     and new.owner_email is not null and new.suspended_at is null and not new.billing_exempt
     and exists (select 1 from public.profiles p where p.id = new.owner_id
                 and p.tenant_id = new.id and p.active and p.role = 'admin') then
    insert into private.trial_manual_deliveries (tenant_id, recipient)
    values (new.id, lower(btrim(new.owner_email))) on conflict (tenant_id) do nothing;
  end if;
  return new;
end;
$$;
create trigger trial_manual_on_activation after update of owner_id on public.tenants
  for each row execute function private.platform_manual_enqueue();

-- Fallback explícito após createUser, inclusive se o Auth gravar app_metadata em etapas.
create function public.platform_manual_enqueue(p_tenant uuid)
returns void language sql security definer set search_path = '' as $$
  insert into private.trial_manual_deliveries (tenant_id, recipient)
  select t.id, lower(btrim(t.owner_email)) from public.tenants t
    join public.profiles p on p.id = t.owner_id and p.tenant_id = t.id
   where t.id = p_tenant and t.signup_source = 'cadastro' and t.trial_ends_at > now()
     and t.suspended_at is null and not t.billing_exempt and t.owner_email is not null
     and p.active and p.role = 'admin'
  on conflict (tenant_id) do nothing
$$;

-- Claim atômico: chamadas simultâneas do cadastro/agendador não duplicam o envio.
-- Lease de 5 minutos. A chave de idempotência do Resend dura 24h; para por volta de 23h.
create function public.platform_manual_claim(p_tenant uuid default null, p_limit integer default 1)
returns setof jsonb language plpgsql security definer set search_path = '' as $$
begin
  update private.trial_manual_deliveries d
     set state = 'failed', claim_token = null, last_error = 'retry_window_closed'
   where d.state in ('pending','sending') and d.next_attempt_at <= now()
     and (d.attempts >= 8 or d.first_attempt_at <= now() - interval '23 hours')
     and (p_tenant is null or d.tenant_id = p_tenant);
  return query
  with eligible as (
    select d.tenant_id from private.trial_manual_deliveries d
    where d.state in ('pending','sending') and d.next_attempt_at <= now()
      and d.attempts < 8 and (d.first_attempt_at is null or d.first_attempt_at > now() - interval '23 hours')
      and (p_tenant is null or d.tenant_id = p_tenant)
    order by d.next_attempt_at, d.tenant_id
    limit greatest(1, least(coalesce(p_limit,1), 3))
    for update skip locked
  ), claimed as (
    update private.trial_manual_deliveries d set
      state = 'sending', claim_token = gen_random_uuid(), attempts = d.attempts + 1,
      first_attempt_at = coalesce(d.first_attempt_at, now()), next_attempt_at = now() + interval '5 minutes'
    from eligible e where d.tenant_id = e.tenant_id
    returning d.tenant_id, d.recipient, d.claim_token
  ) select jsonb_build_object('tenant_id',c.tenant_id,'recipient',c.recipient,'claim_token',c.claim_token) from claimed c;
end;
$$;

-- Só a tentativa que possui o token de claim pode completar a entrega.
create function public.platform_manual_finish(p_tenant uuid, p_claim uuid, p_provider_id text, p_error text, p_retry boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update private.trial_manual_deliveries d set
    state = case when nullif(p_provider_id,'') is not null then 'sent'
      when p_retry and d.attempts < 8 and d.first_attempt_at > now() - interval '23 hours' then 'pending'
      else 'failed' end,
    provider_id = nullif(left(p_provider_id,200),''),
    last_error = case when nullif(p_provider_id,'') is not null then null else left(coalesce(nullif(p_error,''),'unknown'),100) end,
    sent_at = case when nullif(p_provider_id,'') is not null then now() else null end,
    claim_token = null,
    next_attempt_at = now() + make_interval(mins => least(120, 5 * (2 ^ least(d.attempts - 1,5))::integer))
  where d.tenant_id = p_tenant and d.state = 'sending' and d.claim_token = p_claim;
  return found;
end;
$$;

-- Usa o agendador/segredo já definido no Vault para cobrança; nenhuma chave nova no banco.
-- Só faz uma chamada se existirem entregas pendentes.
create function private.platform_manual_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  if not exists (select 1 from private.trial_manual_deliveries
    where state in ('pending','sending') and next_attempt_at <= now()) then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'rodatrampo_billing_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'rodatrampo_billing_secret';
  if v_url is null or v_secret is null or v_url !~ '/integracoes/asaas/cobrancas$' then return; end if;
  perform net.http_post(
    url := regexp_replace(v_url, '/integracoes/asaas/cobrancas$', '/integracoes/manual/processar'),
    headers := jsonb_build_object('Content-Type','application/json','x-vetta-cron',v_secret),
    body := '{}'::jsonb, timeout_milliseconds := 55000);
end;
$$;
do $$
begin
  perform cron.schedule('rodatrampo-manual-teste', '*/2 * * * *', 'select private.platform_manual_tick()');
exception when others then
  raise notice 'pg_cron indisponível; o envio imediato funciona, mas o retry precisa ser configurado.';
end;
$$;

revoke all on function private.platform_manual_enqueue(), private.platform_manual_tick(),
  public.platform_manual_enqueue(uuid), public.platform_manual_claim(uuid, integer), public.platform_manual_finish(uuid, uuid, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.platform_manual_enqueue(uuid), public.platform_manual_claim(uuid, integer),
  public.platform_manual_finish(uuid, uuid, text, text, boolean) to service_role;
select private.assign_definer_owner();
