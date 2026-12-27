-- =============================================================================
-- E-mails automáticos da plataforma para as locadoras (enviados pelo Resend)
-- =============================================================================
-- Tipos: boas-vindas, teste acabando (3 dias e último dia), teste encerrado, pagamento
-- recebido e acesso bloqueado. Destinatários: administradores ativos da locadora.
-- O banco decide O QUE enviar (platform_email_pending) e registra cada envio em
-- tenant_emails (único por locadora + tipo + referência): nada sai duas vezes.
-- A aplicação envia logo após o evento (cadastro, pagamento) e o pg_cron, a cada hora,
-- envia o que estiver pendente. Lembretes só das 8h às 20h (Brasília).
-- =============================================================================

create table public.tenant_emails (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  kind        text not null check (kind in ('boas_vindas', 'teste_3_dias', 'teste_ultimo_dia', 'teste_encerrado', 'pagamento_recebido', 'acesso_bloqueado')),
  ref         text not null check (char_length(ref) between 1 and 100),
  recipients  text[] not null default '{}',
  status      text not null default 'enviando' check (status in ('enviando', 'enviado', 'erro')),
  attempts    smallint not null default 1,
  provider_id text,
  error       text check (error is null or char_length(error) <= 500),
  sent_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint tenant_emails_unique unique (tenant_id, kind, ref)
);

comment on table public.tenant_emails is
  'E-mails automáticos enviados às locadoras (um por locadora + tipo + referência). Só a service role acessa.';

create index tenant_emails_tenant_idx on public.tenant_emails (tenant_id, created_at desc);
create trigger tenant_emails_set_updated_at before update on public.tenant_emails
  for each row execute function private.set_updated_at();

alter table public.tenant_emails enable row level security;
revoke all on public.tenant_emails from anon, authenticated;

-- Administradores ativos da locadora (destinatários); sem nenhum, o e-mail do responsável.
create or replace function private.platform_email_recipients(p_tenant uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select array_agg(distinct lower(p.email) order by lower(p.email))
       from public.profiles p
      where p.tenant_id = p_tenant and p.active and p.role = 'admin' and p.email is not null
        and not exists (select 1 from public.platform_admins a where a.user_id = p.id)),
    (select array[lower(t.owner_email)] from public.tenants t where t.id = p_tenant and t.owner_email is not null),
    '{}'::text[])
$$;

-- E-mails a enviar agora. Cada linha traz os dados que o modelo usa.
create or replace function public.platform_email_pending(p_limit integer default 50)
returns table (tenant_id uuid, kind text, ref text, recipients text[], data jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  s public.platform_settings;
  v_today date := private.today_br();
  v_hour integer := extract(hour from now() at time zone 'America/Sao_Paulo')::integer;
  v_daytime boolean;
begin
  select * into s from public.platform_settings where id = 1;
  v_daytime := v_hour between 8 and 19;
  return query
  with t as (
    select t.*, private.tenant_state(t, s.grace_days) as state,
           (t.trial_ends_at at time zone 'America/Sao_Paulo')::date as trial_end,
           private.tenant_monthly_price(t, s) as price,
           greatest(private.tenant_billable_vehicles(t.id), 1) as vehicles,
           coalesce((select nullif(btrim(cs.trade_name), '') from public.company_settings cs where cs.tenant_id = t.id), t.name) as display_name
      from public.tenants t
     where t.suspended_at is null
  ),
  candidates as (
    -- Boas-vindas: cadastros pelo site dos últimos 2 dias.
    select t.id, 'boas_vindas'::text as kind, '1'::text as ref, t.display_name,
           jsonb_build_object('trial_ends_at', t.trial_ends_at, 'trial_days', s.trial_days) as extra
      from t where t.signup_source = 'cadastro' and t.created_at > now() - interval '2 days'
    union all
    -- Teste acabando: faltam 2–3 dias / último dia (0–1).
    select t.id, 'teste_3_dias', t.trial_end::text, t.display_name,
           jsonb_build_object('trial_ends_at', t.trial_ends_at, 'days_left', t.trial_end - v_today, 'auto_billing', t.asaas_customer_id is not null)
      from t where v_daytime and t.state = 'teste' and not t.billing_exempt and t.trial_end - v_today between 2 and 3
    union all
    select t.id, 'teste_ultimo_dia', t.trial_end::text, t.display_name,
           jsonb_build_object('trial_ends_at', t.trial_ends_at, 'days_left', t.trial_end - v_today, 'auto_billing', t.asaas_customer_id is not null)
      from t where v_daytime and t.state = 'teste' and not t.billing_exempt and t.trial_end - v_today between 0 and 1
    union all
    -- Teste encerrado sem pagamento (últimos 30 dias).
    select t.id, 'teste_encerrado', t.trial_end::text, t.display_name,
           jsonb_build_object('trial_ends_at', t.trial_ends_at, 'auto_billing', t.asaas_customer_id is not null)
      from t where v_daytime and t.state = 'teste_expirado' and not t.billing_exempt and t.trial_end >= v_today - 30
    union all
    -- Acesso bloqueado por falta de pagamento (bloqueio nos últimos 30 dias).
    select t.id, 'acesso_bloqueado', t.paid_until::text, t.display_name,
           jsonb_build_object('paid_until', t.paid_until, 'auto_billing', t.asaas_customer_id is not null)
      from t where v_daytime and t.state = 'bloqueada' and not t.billing_exempt and t.paid_until + s.grace_days + 1 >= v_today - 30
    union all
    -- Pagamento recebido (registrado nos últimos 7 dias e não estornado).
    select t.id, 'pagamento_recebido', tp.id::text, t.display_name,
           jsonb_build_object('amount', tp.amount, 'paid_on', tp.paid_on, 'period_start', tp.period_start,
                              'period_end', tp.period_end, 'method', tp.method, 'months', tp.months)
      from t join public.tenant_payments tp on tp.tenant_id = t.id
     where tp.reversed_at is null and tp.created_at > now() - interval '7 days' and not t.billing_exempt
  )
  select c.id, c.kind, c.ref, private.platform_email_recipients(c.id),
         c.extra || jsonb_build_object('tenant_name', c.display_name, 'monthly_price', t.price, 'vehicles', t.vehicles,
                                       'price_per_vehicle', coalesce(t.price_per_vehicle, s.price_per_vehicle),
                                       'grace_days', s.grace_days, 'contact_email', s.contact_email)
    from candidates c join t on t.id = c.id
   where cardinality(private.platform_email_recipients(c.id)) > 0
     and not exists (
       select 1 from public.tenant_emails e
        where e.tenant_id = c.id and e.kind = c.kind and e.ref = c.ref
          and (e.status = 'enviado' or e.attempts >= 3 or (e.status = 'enviando' and e.updated_at > now() - interval '10 minutes')))
   order by case c.kind when 'pagamento_recebido' then 0 when 'boas_vindas' then 1 else 2 end
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- Reserva o envio (evita dois envios simultâneos). Retorna null se já foi enviado ou está em envio.
create or replace function public.platform_email_claim(p_tenant uuid, p_kind text, p_ref text, p_recipients text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.tenant_emails as e (tenant_id, kind, ref, recipients)
  values (p_tenant, p_kind, p_ref, coalesce(p_recipients, '{}'))
  on conflict on constraint tenant_emails_unique do update
     set status = 'enviando', attempts = e.attempts + 1, recipients = excluded.recipients, error = null
   where e.status <> 'enviado' and e.attempts < 3
     and (e.status = 'erro' or e.updated_at < now() - interval '10 minutes')
  returning e.id into v_id;
  return v_id;
end;
$$;

create or replace function public.platform_email_result(p_id uuid, p_ok boolean, p_provider_id text, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.tenant_emails
     set status = case when p_ok then 'enviado' else 'erro' end,
         provider_id = case when p_ok then left(p_provider_id, 100) else provider_id end,
         error = case when p_ok then null else left(coalesce(nullif(btrim(p_error), ''), 'Falha no envio.'), 500) end,
         sent_at = case when p_ok then now() else sent_at end
   where id = p_id
$$;

-- Agendador: endereço e segredo do processador de e-mails no Vault.
create or replace function public.platform_email_set_dispatcher(p_url text, p_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_url !~ '^https?://' or char_length(coalesce(p_secret, '')) < 32 then
    raise exception 'Endereço ou segredo do processador de e-mails inválido.' using errcode = '22023';
  end if;
  select id into v_id from vault.secrets where name = 'rodatrampo_email_url';
  if v_id is null then perform vault.create_secret(p_url, 'rodatrampo_email_url'); else perform vault.update_secret(v_id, p_url); end if;
  select id into v_id from vault.secrets where name = 'rodatrampo_email_secret';
  if v_id is null then perform vault.create_secret(p_secret, 'rodatrampo_email_secret'); else perform vault.update_secret(v_id, p_secret); end if;
end;
$$;

create or replace function private.platform_email_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.platform_email_pending(1)) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'rodatrampo_email_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'rodatrampo_email_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  begin
    perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-vetta-cron', v_secret),
                          body := '{}'::jsonb, timeout_milliseconds := 55000);
  exception when others then
    raise notice 'Processador de e-mails indisponível: %', sqlerrm;
  end;
end;
$$;

do $$
begin
  perform cron.schedule('rodatrampo-emails', '15 * * * *', 'select private.platform_email_tick()');
exception when others then
  raise notice 'pg_cron indisponível (%); os e-mails pendentes só saem pelos envios imediatos.', sqlerrm;
end;
$$;

revoke all on function
  private.platform_email_recipients(uuid), private.platform_email_tick(),
  public.platform_email_pending(integer), public.platform_email_claim(uuid, text, text, text[]),
  public.platform_email_result(uuid, boolean, text, text), public.platform_email_set_dispatcher(text, text)
from public, anon, authenticated;

grant execute on function
  public.platform_email_pending(integer), public.platform_email_claim(uuid, text, text, text[]),
  public.platform_email_result(uuid, boolean, text, text), public.platform_email_set_dispatcher(text, text)
to service_role;

grant execute on all functions in schema public, private to rt_definer;
select private.assign_definer_owner();
