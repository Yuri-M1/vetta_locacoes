-- =============================================================================
-- Rodatrampo — arquitetura multi-tenant (SaaS)
--
-- Cada locadora cliente é um "tenant" (public.tenants). Todos os dados de negócio
-- ganham tenant_id e são isolados no PostgreSQL:
--   * authenticated: política RESTRICTIVE em cada tabela (tenant_id = tenant do usuário),
--     somada às políticas permissivas já existentes (papéis admin/gerente/operador).
--   * funções SECURITY DEFINER: passam a pertencer ao papel rt_definer, que NÃO ignora RLS.
--     Dentro delas, as linhas também ficam restritas ao tenant de quem chamou. Rotinas do
--     sistema (pg_cron, webhooks pela service role) não têm usuário: veem tudo, ou só um
--     tenant quando definem app.tenant_id (set_config) antes de agir.
--   * Storage: o primeiro segmento do caminho é o registro dono do arquivo; a política
--     confere que esse registro é visível (mesmo tenant). Logomarcas novas usam o tenant
--     como prefixo.
--
-- Assinatura: 7 dias de teste a partir do cadastro; depois disso, sem pagamento, o
-- acesso fica bloqueado (current_app_role() e current_tenant_id() devolvem null e
-- nenhuma política libera dados). O painel da plataforma (platform_admins) registra os
-- pagamentos e acompanha clientes, inadimplência e previsão de receita.
--
-- Os dados que já existiam pertencem ao tenant da Vetta Locações (id fixo abaixo),
-- de responsabilidade de yuri.yca@gmail.com, isento de cobrança.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tabelas da plataforma
-- -----------------------------------------------------------------------------

create table public.tenants (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(btrim(name)) between 2 and 120),
  owner_id          uuid references auth.users (id) on delete set null,
  owner_email       text,
  trial_ends_at     timestamptz not null default now() + interval '7 days',
  paid_until        date,
  billing_exempt    boolean not null default false,
  price_per_vehicle numeric(14, 2) check (price_per_vehicle is null or price_per_vehicle >= 0),
  suspended_at      timestamptz,
  suspended_reason  text check (suspended_reason is null or char_length(suspended_reason) <= 500),
  notes             text check (notes is null or char_length(notes) <= 4000),
  signup_source     text not null default 'cadastro' check (signup_source in ('cadastro', 'plataforma', 'legado')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table public.tenants is
  'Locadoras clientes do Rodatrampo (SaaS). Cada uma enxerga apenas os próprios dados. '
  'paid_until = último dia coberto por pagamento; price_per_vehicle nulo = preço por veículo padrão da plataforma.';

create index tenants_owner_email_idx on public.tenants (lower(owner_email));
create trigger tenants_set_updated_at before update on public.tenants
  for each row execute function private.set_updated_at();

create table public.platform_settings (
  id                   smallint primary key default 1 check (id = 1),
  price_per_vehicle    numeric(14, 2) not null default 29.90 check (price_per_vehicle >= 0),
  trial_days           smallint not null default 7 check (trial_days between 1 and 90),
  grace_days           smallint not null default 5 check (grace_days between 0 and 30),
  payment_instructions text check (payment_instructions is null or char_length(payment_instructions) <= 2000),
  contact_email        text check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  contact_whatsapp     text check (contact_whatsapp is null or contact_whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  updated_at           timestamptz not null default now(),
  updated_by           uuid references auth.users (id) on delete set null
);

comment on table public.platform_settings is
  'Parâmetros comerciais do Rodatrampo: preço mensal por veículo, dias de teste, tolerância de atraso e instruções de pagamento.';
comment on column public.platform_settings.grace_days is
  'Dias de tolerância após o fim do período pago antes de bloquear o acesso (não se aplica ao fim do teste).';

insert into public.platform_settings (id, contact_email) values (1, 'adm@rodatrampo.com');

create table public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.platform_admins is 'Administradores do Rodatrampo (painel da plataforma). Não pertencem a nenhum tenant.';

create table public.tenant_payments (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants (id) on delete cascade,
  amount           numeric(14, 2) not null check (amount > 0),
  paid_on          date not null,
  months           smallint not null check (months between 1 and 24),
  period_start     date not null,
  period_end       date not null,
  method           text not null default 'pix' check (method in ('pix', 'boleto', 'cartao', 'transferencia', 'dinheiro', 'outro')),
  notes            text check (notes is null or char_length(notes) <= 1000),
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  reversed_at      timestamptz,
  reversed_by      uuid references auth.users (id) on delete set null,
  reversal_reason  text,
  constraint tenant_payments_period_check check (period_end >= period_start),
  constraint tenant_payments_reversal_check check ((reversed_at is null) = (reversal_reason is null))
);

comment on table public.tenant_payments is 'Mensalidades pagas pelas locadoras ao Rodatrampo (registradas no painel da plataforma).';

create index tenant_payments_tenant_idx on public.tenant_payments (tenant_id, period_end desc);
create index tenant_payments_paid_on_idx on public.tenant_payments (paid_on) where reversed_at is null;

-- Contadores por tenant (números LOC-000001, recibos, despesas…): cada locadora começa do 1.
create table private.tenant_counters (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name      text not null,
  value     integer not null,
  primary key (tenant_id, name)
);

-- Tentativas de cadastro (limite por IP; o IP é guardado só como hash).
create table private.signup_attempts (
  id         bigint generated always as identity primary key,
  ip_hash    text not null,
  created_at timestamptz not null default now()
);
create index signup_attempts_ip_idx on private.signup_attempts (ip_hash, created_at desc);

alter table public.tenants enable row level security;
alter table public.platform_settings enable row level security;
alter table public.platform_admins enable row level security;
alter table public.tenant_payments enable row level security;
revoke all on public.tenants, public.platform_settings, public.platform_admins, public.tenant_payments from anon;
revoke insert, update, delete, truncate on public.tenants, public.platform_settings, public.platform_admins, public.tenant_payments from authenticated;
revoke all on public.platform_admins, public.tenant_payments, public.platform_settings from authenticated;

-- Tenant legado: os dados que já existiam (Vetta Locações).
insert into public.tenants (id, name, trial_ends_at, billing_exempt, signup_source, notes)
select '00000000-0000-4000-a000-000000000001',
       coalesce(nullif(btrim(cs.trade_name), ''), nullif(btrim(cs.legal_name), ''), 'Vetta Locações'),
       now(), true, 'legado',
       'Dados anteriores à arquitetura multi-tenant. Desenvolvedora do Rodatrampo: isenta de mensalidade.'
  from public.company_settings cs
 where cs.id = 1;

insert into public.tenants (id, name, trial_ends_at, billing_exempt, signup_source)
select '00000000-0000-4000-a000-000000000001', 'Vetta Locações', now(), true, 'legado'
 where not exists (select 1 from public.tenants);

-- -----------------------------------------------------------------------------
-- 2. Situação da assinatura e identificação do tenant
-- -----------------------------------------------------------------------------

alter table public.profiles add column tenant_id uuid references public.tenants (id) on delete cascade;
update public.profiles set tenant_id = '00000000-0000-4000-a000-000000000001';
create index profiles_tenant_idx on public.profiles (tenant_id);
comment on column public.profiles.tenant_id is 'Locadora do usuário. Nulo para administradores da plataforma.';

update public.tenants t
   set owner_id = p.id, owner_email = p.email
  from (
    select p.id, p.email from public.profiles p
     order by (lower(p.email) = 'yuri.yca@gmail.com') desc, (p.role = 'admin') desc, p.created_at
     limit 1
  ) p
 where t.id = '00000000-0000-4000-a000-000000000001';

insert into public.platform_admins (user_id)
select u.id from auth.users u where lower(u.email) = 'adm@rodatrampo.com'
on conflict do nothing;
update public.profiles set tenant_id = null
 where id in (select user_id from public.platform_admins);

-- teste | teste_expirado | em_dia | atrasada | bloqueada | suspensa | isenta
create or replace function private.tenant_state(t public.tenants, p_grace integer)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when t.suspended_at is not null then 'suspensa'
    when t.billing_exempt then 'isenta'
    when t.paid_until is null then case when now() < t.trial_ends_at then 'teste' else 'teste_expirado' end
    when t.paid_until >= private.today_br() then 'em_dia'
    when t.paid_until + coalesce(p_grace, 0) >= private.today_br() then 'atrasada'
    else 'bloqueada'
  end
$$;

create or replace function private.tenant_state_allows(p_state text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_state in ('teste', 'em_dia', 'atrasada', 'isenta')
$$;

create or replace function private.tenant_has_access(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select private.tenant_state_allows(private.tenant_state(t, s.grace_days))
      from public.tenants t cross join public.platform_settings s
     where t.id = p_tenant and s.id = 1
  ), false)
$$;

-- Usado pela auditoria: na exclusão de uma locadora (cascata) o tenant já não existe.
create or replace function private.tenant_exists(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.tenants where id = p_tenant)
$$;

-- Tenant do perfil, sem conferir a assinatura (tela de assinatura bloqueada).
create or replace function private.profile_tenant_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.tenant_id from public.profiles p where p.id = (select auth.uid()) and p.active
$$;

-- Tenant em uso. Com usuário: o do perfil, se ativo e com acesso liberado.
-- Sem usuário (rotinas do sistema): app.tenant_id definido pela própria rotina, ou o
-- cabeçalho x-rodatrampo-tenant quando a chamada vem da service role (scripts/testes).
create or replace function private.current_tenant_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_claims jsonb;
begin
  if v_uid is null then
    v_tenant := nullif(current_setting('app.tenant_id', true), '')::uuid;
    if v_tenant is null then
      v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
      if v_claims ->> 'role' = 'service_role' then
        begin
          v_tenant := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-rodatrampo-tenant';
        exception when others then
          v_tenant := null;
        end;
      end if;
    end if;
    return v_tenant;
  end if;
  select p.tenant_id into v_tenant from public.profiles p where p.id = v_uid and p.active;
  if v_tenant is null or not private.tenant_has_access(v_tenant) then
    return null;
  end if;
  return v_tenant;
end;
$$;

-- Valor padrão de tenant_id nas inserções: usuário sem locadora liberada recebe 42501
-- (sem permissão) em vez de "campo obrigatório".
create or replace function private.insert_tenant_id()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v uuid := private.current_tenant_id();
begin
  if v is null and auth.uid() is not null then
    raise exception 'Sem acesso aos dados da locadora.' using errcode = '42501';
  end if;
  return v;
end;
$$;

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.platform_admins a where a.user_id = (select auth.uid()))
$$;

-- Papel do usuário autenticado: null se inativo, sem locadora ou com a assinatura bloqueada.
create or replace function private.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
    from public.profiles p
   where p.id = (select auth.uid())
     and p.active
     and p.tenant_id is not null
     and private.tenant_has_access(p.tenant_id)
$$;

revoke all on function private.tenant_state(public.tenants, integer), private.tenant_state_allows(text),
  private.tenant_has_access(uuid), private.tenant_exists(uuid), private.profile_tenant_id(), private.current_tenant_id(),
  private.insert_tenant_id(), private.is_platform_admin()
from public;
grant execute on function private.tenant_has_access(uuid), private.profile_tenant_id(), private.current_tenant_id(), private.insert_tenant_id(),
  private.is_platform_admin(), private.tenant_state_allows(text), private.tenant_exists(uuid)
to authenticated, service_role;

create policy tenants_select_own on public.tenants
  for select to authenticated
  using (id = (select private.profile_tenant_id()));
grant select on public.tenants to authenticated;

-- -----------------------------------------------------------------------------
-- 3. tenant_id em todas as tabelas de negócio
-- -----------------------------------------------------------------------------

-- Papéis são do cluster (sobrevivem a um reset do banco local).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'rt_definer') then
    create role rt_definer nologin;
  end if;
end;
$$;
grant rt_definer to postgres;
-- auth.uid()/auth.jwt() exigem USAGE no schema auth; anon tem e não possui políticas nas
-- tabelas do sistema (conferido no teste pgTAP 18).
grant anon to rt_definer;
grant usage, create on schema public, private to rt_definer;
grant usage on schema extensions to rt_definer;

do $$
declare
  t text;
  v_tables text[] := array[
    'audit_logs', 'company_settings', 'contract_documents', 'contract_templates', 'contract_versions', 'contracts',
    'deposit_movements', 'driver_documents', 'drivers', 'expense_files', 'expense_recurrences', 'expenses',
    'inspection_photos', 'inspections', 'maintenance_categories', 'maintenance_files', 'maintenance_records',
    'message_dispatches', 'message_templates', 'messages', 'notifications', 'payment_files', 'payments',
    'planned_maintenances', 'receivable_adjustments', 'receivables', 'rental_events', 'rental_simulations',
    'rental_vehicles', 'rentals', 'vehicle_documents', 'vehicle_photos', 'vehicle_types', 'vehicles',
    'whatsapp_messages'
  ];
  v_disabled text;
begin
  -- Os gatilhos de auditoria e de "updated_at" não devem registrar o preenchimento.
  for t in select unnest(v_tables) loop
    execute format('alter table public.%I disable trigger user', t);
    execute format('alter table public.%I add column tenant_id uuid references public.tenants (id) on delete cascade', t);
    execute format('update public.%I set tenant_id = %L', t, '00000000-0000-4000-a000-000000000001');
    execute format('alter table public.%I enable trigger user', t);
    execute format('alter table public.%I alter column tenant_id set default private.insert_tenant_id()', t);
    if t <> 'audit_logs' then
      execute format('alter table public.%I alter column tenant_id set not null', t);
    end if;
    execute format('create index %I on public.%I (tenant_id)', t || '_tenant_idx', t);

    execute format($p$create policy tenant_isolation on public.%I as restrictive for all to authenticated
      using (tenant_id = (select private.current_tenant_id()))
      with check (tenant_id = (select private.current_tenant_id()))$p$, t);
    execute format('create policy definer_access on public.%I for all to rt_definer using (true) with check (true)', t);
    execute format($p$create policy definer_tenant on public.%I as restrictive for all to rt_definer
      using (tenant_id = (select private.current_tenant_id())
             or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
      with check (tenant_id = (select private.current_tenant_id())
             or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))$p$, t);
    execute format('comment on column public.%I.tenant_id is %L', t, 'Locadora (tenant) dona do registro.');
  end loop;
end;
$$;

-- Perfis: o próprio perfil sempre aparece (inclusive com a assinatura bloqueada).
create policy tenant_isolation on public.profiles as restrictive for all to authenticated
  using (id = (select auth.uid()) or tenant_id = (select private.current_tenant_id()))
  with check (id = (select auth.uid()) or tenant_id = (select private.current_tenant_id()));
create policy definer_access on public.profiles for all to rt_definer using (true) with check (true);
create policy definer_tenant on public.profiles as restrictive for all to rt_definer
  using (id = (select auth.uid()) or tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
  with check (id = (select auth.uid()) or tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null));

grant select, insert, update, delete on all tables in schema public to rt_definer;
grant select, insert, update, delete on all tables in schema private to rt_definer;
grant usage, select on all sequences in schema public, private to rt_definer;
alter default privileges in schema public grant select, insert, update, delete on tables to rt_definer;
alter default privileges in schema public grant usage, select on sequences to rt_definer;
-- Tabelas da plataforma: rt_definer não tem política, então não as lê.
revoke all on private.tenant_counters, private.signup_attempts from rt_definer;

-- Configurações da empresa: uma linha por tenant. A coluna id (sempre 1) fica por
-- compatibilidade: "where id = 1" continua achando a linha do tenant, filtrada pela RLS.
alter table public.company_settings drop constraint company_settings_pkey;
alter table public.company_settings drop constraint if exists company_settings_id_check;
alter table public.company_settings add constraint company_settings_pkey primary key (tenant_id);
comment on column public.company_settings.id is 'Sempre 1 (compatibilidade). A chave é tenant_id.';

-- Auditoria: o tenant vem da própria linha alterada.
create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_changed text[];
  v_id text;
  v_tenant uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old := to_jsonb(old);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new := to_jsonb(new);
  end if;

  if tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key)
      into v_changed
      from jsonb_each(v_new) n
     where n.key not in ('updated_at', 'updated_by')
       and n.value is distinct from v_old -> n.key;
    if v_changed is null then
      return null;
    end if;
  end if;

  v_id := coalesce(v_new ->> 'id', v_old ->> 'id');
  v_tenant := coalesce((v_new ->> 'tenant_id')::uuid, (v_old ->> 'tenant_id')::uuid, private.current_tenant_id());

  -- Exclusão da locadora (cascata): o tenant já não existe e o histórico some junto.
  if v_tenant is not null and not private.tenant_exists(v_tenant) then
    return null;
  end if;

  insert into public.audit_logs (tenant_id, actor_id, actor_email, action, table_name, record_id, changed_fields, old_data, new_data)
  values (v_tenant, (select auth.uid()), (select auth.jwt() ->> 'email'), tg_op, tg_table_name, v_id, v_changed, v_old, v_new);
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Unicidade por tenant
-- -----------------------------------------------------------------------------

do $$
declare
  r record;
begin
  for r in select * from (values
    ('drivers', 'drivers_cpf_key', '(tenant_id, cpf) where deleted_at is null'),
    ('drivers', 'drivers_cnh_key', '(tenant_id, cnh_number) where deleted_at is null'),
    ('vehicles', 'vehicles_plate_key', '(tenant_id, plate) where deleted_at is null'),
    ('vehicles', 'vehicles_renavam_key', '(tenant_id, renavam) where deleted_at is null and renavam is not null'),
    ('vehicles', 'vehicles_chassis_key', '(tenant_id, chassis) where deleted_at is null and chassis is not null'),
    ('maintenance_categories', 'maintenance_categories_name_key', '(tenant_id, private.normalize_search(name))'),
    ('vehicle_types', 'vehicle_types_name_key', '(tenant_id, private.normalize_search(name))'),
    ('rentals', 'rentals_number_key', '(tenant_id, number)'),
    ('expenses', 'expenses_number_key', '(tenant_id, number)'),
    ('maintenance_records', 'maintenance_records_number_key', '(tenant_id, number)'),
    ('payments', 'payments_receipt_number_key', '(tenant_id, receipt_number)'),
    ('contracts', 'contracts_number_key', '(tenant_id, number)'),
    ('contract_templates', 'contract_templates_version_key', '(tenant_id, version)'),
    ('contract_templates', 'contract_templates_current_key', '(tenant_id, kind) where is_current'),
    ('inspections', 'inspections_number_key', '(tenant_id, number)'),
    ('expense_recurrences', 'expense_recurrences_number_key', '(tenant_id, number)'),
    ('planned_maintenances', 'planned_maintenances_number_key', '(tenant_id, number)'),
    ('message_templates', 'message_templates_meta_name_language_key', '(tenant_id, meta_name, language)'),
    ('rental_simulations', 'rental_simulations_number_key', '(tenant_id, number)')
  ) as v(tbl, idx, def) loop
    if exists (select 1 from pg_constraint where conname = r.idx and conrelid = ('public.' || r.tbl)::regclass) then
      execute format('alter table public.%I drop constraint %I', r.tbl, r.idx);
    else
      execute format('drop index if exists public.%I', r.idx);
    end if;
    execute format('create unique index %I on public.%I %s', r.idx, r.tbl, r.def);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Numeração por tenant (substitui as colunas identity)
-- -----------------------------------------------------------------------------

create or replace function private.next_tenant_number(p_tenant uuid, p_name text)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  insert into private.tenant_counters as c (tenant_id, name, value)
  values (p_tenant, p_name, 1)
  on conflict (tenant_id, name) do update set value = c.value + 1
  returning value
$$;

create or replace function private.assign_tenant_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v integer;
begin
  if new.tenant_id is null then
    raise exception 'Registro sem locadora (tenant).' using errcode = '23502';
  end if;
  v := private.next_tenant_number(new.tenant_id, tg_table_name);
  if tg_table_name = 'payments' then
    new.receipt_number := v;
  else
    new.number := v;
  end if;
  return new;
end;
$$;

revoke all on function private.next_tenant_number(uuid, text), private.assign_tenant_number() from public;

do $$
declare
  r record;
begin
  for r in select * from (values
    ('rentals', 'number'), ('expenses', 'number'), ('maintenance_records', 'number'), ('payments', 'receipt_number'),
    ('inspections', 'number'), ('expense_recurrences', 'number'), ('planned_maintenances', 'number'), ('rental_simulations', 'number')
  ) as v(tbl, col) loop
    execute format('alter table public.%I alter column %I drop identity if exists', r.tbl, r.col);
    execute format('alter table public.%I alter column %I set not null', r.tbl, r.col);
    -- Padrão só para o insert não precisar informar: o gatilho sempre define o número.
    execute format('alter table public.%I alter column %I set default 0', r.tbl, r.col);
    -- "a00_" garante que o número existe antes dos demais gatilhos BEFORE INSERT.
    execute format('create trigger %I before insert on public.%I for each row execute function private.assign_tenant_number()',
                   'a00_' || r.tbl || '_number', r.tbl);
    execute format($q$insert into private.tenant_counters (tenant_id, name, value)
                      select tenant_id, %L, max(%I) from public.%I group by tenant_id$q$, r.tbl, r.col, r.tbl);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Usuários: locadora vinda do app_metadata (só a service role define)
-- -----------------------------------------------------------------------------

create or replace function private.try_uuid(p text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;

create or replace function private.meta_tenant(p_meta jsonb)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.id from public.tenants t where t.id = private.try_uuid(p_meta ->> 'tenant_id')
$$;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := 'operador';
  v_name text;
  v_tenant uuid := private.meta_tenant(new.raw_app_meta_data);
  v_platform boolean := coalesce(new.raw_app_meta_data ->> 'platform_admin', '') = 'true';
begin
  if new.raw_app_meta_data ->> 'role' in ('admin', 'gerente', 'operador') then
    v_role := (new.raw_app_meta_data ->> 'role')::public.app_role;
  end if;

  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if v_name is null or char_length(v_name) < 2 then
    v_name := split_part(new.email, '@', 1);
  end if;

  -- Sem papel definido pela service role (autocadastro religado por engano), nasce inativa.
  insert into public.profiles (id, full_name, email, role, tenant_id, active)
  values (new.id, left(v_name, 120), new.email, v_role, case when v_platform then null else v_tenant end,
          v_platform or coalesce(new.raw_app_meta_data ->> 'role' in ('admin', 'gerente', 'operador'), false));

  if v_platform then
    insert into public.platform_admins (user_id) values (new.id) on conflict do nothing;
  elsif v_tenant is not null then
    update public.tenants set owner_id = new.id, owner_email = new.email where id = v_tenant and owner_id is null;
  end if;
  return new;
end;
$$;

-- O GoTrue grava o app_metadata num UPDATE logo após o INSERT: sincroniza papel, locadora
-- (só quando o perfil ainda não tem uma: ninguém muda de locadora) e administrador da plataforma.
create or replace function private.sync_user_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.meta_tenant(new.raw_app_meta_data);
begin
  if new.raw_app_meta_data ->> 'role' in ('admin', 'gerente', 'operador')
     and new.raw_app_meta_data ->> 'role' is distinct from old.raw_app_meta_data ->> 'role' then
    -- A primeira atribuição de papel ativa a conta; trocas posteriores não reativam quem foi desativado.
    update public.profiles
       set role = (new.raw_app_meta_data ->> 'role')::public.app_role,
           active = case when old.raw_app_meta_data ->> 'role' is null then true else active end
     where id = new.id;
  end if;
  if coalesce(new.raw_app_meta_data ->> 'platform_admin', '') = 'true' then
    insert into public.platform_admins (user_id) values (new.id) on conflict do nothing;
    update public.profiles set active = true where id = new.id and coalesce(old.raw_app_meta_data ->> 'platform_admin', '') <> 'true';
  elsif v_tenant is not null then
    update public.profiles set tenant_id = v_tenant where id = new.id and tenant_id is null;
    update public.tenants set owner_id = new.id, owner_email = new.email where id = v_tenant and owner_id is null;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_role_changed on auth.users;
create trigger on_auth_user_role_changed
  after update of raw_app_meta_data on auth.users
  for each row
  when (old.raw_app_meta_data is distinct from new.raw_app_meta_data)
  execute function private.sync_user_role();

create or replace function private.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.tenant_id is distinct from old.tenant_id
     and (old.tenant_id is not null or (select auth.uid()) is not null) then
    raise exception 'Um usuário não pode mudar de locadora.' using errcode = '42501';
  end if;

  if (select auth.uid()) is not null and not private.has_role('admin') then
    if new.role is distinct from old.role
       or new.active is distinct from old.active
       or new.email is distinct from old.email then
      raise exception 'Somente administradores podem alterar papel, situação ou e-mail de usuários.'
        using errcode = '42501';
    end if;
  end if;

  if old.tenant_id is not null and old.role = 'admin' and old.active
     and (new.role <> 'admin' or not new.active)
     and not exists (
       select 1 from public.profiles p
        where p.id <> old.id and p.tenant_id = old.tenant_id and p.role = 'admin' and p.active
     ) then
    raise exception 'O sistema precisa de pelo menos um administrador ativo.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Storage: o arquivo pertence ao registro do primeiro segmento do caminho
-- -----------------------------------------------------------------------------

-- SECURITY INVOKER: roda com a RLS de quem pede o arquivo (mesmo tenant e papel).
create or replace function private.storage_object_allowed(p_bucket text, p_name text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  p1 text := split_part(p_name, '/', 1);
  p2 uuid := private.try_uuid(split_part(p_name, '/', 2));
  id1 uuid := private.try_uuid(p1);
begin
  case p_bucket
    when 'drivers' then
      return exists (select 1 from public.drivers where id = id1);
    when 'vehicles' then
      if p1 = 'maintenance' then
        return exists (select 1 from public.maintenance_records where id = p2);
      end if;
      return exists (select 1 from public.vehicles where id = id1);
    when 'inspections' then
      return exists (select 1 from public.inspections where id = id1);
    when 'contracts' then
      return exists (select 1 from public.rentals where id = id1);
    when 'financial-documents' then
      if p1 = 'expenses' then
        return exists (select 1 from public.expenses where id = p2);
      elsif p1 = 'payments' then
        return exists (select 1 from public.payments where id = p2);
      end if;
      return false;
    when 'branding' then
      return id1 is not null and id1 = private.current_tenant_id()
          or exists (select 1 from public.company_settings where logo_path = p_name);
    else
      return false;
  end case;
end;
$$;

revoke all on function private.storage_object_allowed(text, text) from public;
grant execute on function private.storage_object_allowed(text, text) to authenticated;
grant execute on function private.try_uuid(text) to authenticated, service_role;

create policy storage_tenant_isolation on storage.objects as restrictive for all to authenticated
  using (private.storage_object_allowed(bucket_id, name))
  with check (private.storage_object_allowed(bucket_id, name));

-- Logomarca pública dos e-mails: por tenant (sem tenant, o logotipo padrão do Rodatrampo).
drop function if exists public.brand_logo_path();
create or replace function public.brand_logo_path(p_tenant uuid default null)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select cs.logo_path from public.company_settings cs where cs.tenant_id = p_tenant
$$;
comment on function public.brand_logo_path(uuid) is 'Caminho da logomarca da locadora no bucket público branding (e-mails de acesso).';
revoke all on function public.brand_logo_path(uuid) from public;
grant execute on function public.brand_logo_path(uuid) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 8. Rotinas do sistema por tenant
-- -----------------------------------------------------------------------------

create or replace function private.messaging_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_url text;
  v_secret text;
begin
  for d in
    select ds.id, ds.tenant_id from public.message_dispatches ds
     where ds.status = 'ativa' and ds.next_run_at <= now() and private.tenant_has_access(ds.tenant_id)
     order by ds.next_run_at limit 50
  loop
    perform set_config('app.tenant_id', d.tenant_id::text, true);
    perform private.dispatch_materialize(d.id);
  end loop;
  perform set_config('app.tenant_id', '', true);
  if not exists (select 1 from public.messages where status = 'pendente' and scheduled_for <= now()) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'vetta_messaging_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'vetta_messaging_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  begin
    perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-vetta-cron', v_secret),
                          body := '{}'::jsonb, timeout_milliseconds := 55000);
  exception when others then
    raise notice 'Processador de mensagens indisponível: %', sqlerrm;
  end;
end;
$$;

create or replace function private.expense_recurrences_fill_all()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_total integer := 0;
begin
  for r in
    select er.id, er.tenant_id from public.expense_recurrences er
     where (er.end_date is null or er.end_date >= private.today_br()) and private.tenant_has_access(er.tenant_id)
  loop
    perform set_config('app.tenant_id', r.tenant_id::text, true);
    v_total := v_total + coalesce(private.expense_recurrence_fill(r.id), 0);
  end loop;
  perform set_config('app.tenant_id', '', true);
  return v_total;
end;
$$;

-- Fila: mensagens de locadora bloqueada não saem.
create or replace function public.messaging_claim(p_limit integer default 50, p_dispatch uuid default null)
returns table(id uuid, phone text, kind text, template_name text, language text, params jsonb, body text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  update public.messages m
     set status = 'falhou', failed_at = now(), error = 'Envio interrompido. Confira no WhatsApp antes de reenviar.'
   where m.status = 'enviando' and m.updated_at < now() - interval '15 minutes';
  update public.messages m
     set status = 'falhou', failed_at = now(), error = 'A janela de 24 horas para texto livre fechou antes do envio.'
   where m.status = 'pendente' and m.kind = 'texto' and m.scheduled_for <= now() and not private.message_window_open(m.driver_id);
  return query
  with c as (
    select m.id from public.messages m
     where m.status = 'pendente' and m.scheduled_for <= now() and (p_dispatch is null or m.dispatch_id = p_dispatch)
       and private.tenant_has_access(m.tenant_id)
     order by m.scheduled_for, m.created_at
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
     for update skip locked
  )
  update public.messages m
     set status = 'enviando', attempts = m.attempts + 1
    from c where m.id = c.id
  returning m.id, m.phone, m.kind, m.template_name, m.language, m.params, m.body;
end;
$$;

-- Resposta do motorista: a locadora é a que falou por último com esse número;
-- sem conversa anterior, a do cadastro do motorista. Sem nenhuma das duas, descarta.
create or replace function public.messaging_webhook_inbound(p_from text, p_provider_id text, p_body text, p_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver uuid;
  v_tenant uuid;
  v_id uuid;
  v_variants text[] := private.br_phone_variants(p_from);
  v_word text := lower(btrim(coalesce(p_body, '')));
begin
  select m.tenant_id, m.driver_id into v_tenant, v_driver from public.messages m
   where m.direction = 'saida' and regexp_replace(m.phone, '\D', '', 'g') = any (v_variants)
   order by m.created_at desc limit 1;
  if v_tenant is null then
    select d.tenant_id, d.id into v_tenant, v_driver from public.drivers d
     where d.deleted_at is null
       and (regexp_replace(coalesce(d.whatsapp, ''), '\D', '', 'g') = any (v_variants)
            or regexp_replace(d.mobile_phone, '\D', '', 'g') = any (v_variants))
     order by (d.status = 'ativo') desc, d.created_at desc limit 1;
  end if;
  if v_tenant is null then
    return null;
  end if;
  insert into public.messages (tenant_id, driver_id, direction, phone, kind, body, status, received_at, provider_message_id, created_by)
  values (v_tenant, v_driver, 'entrada', '+' || regexp_replace(p_from, '\D', '', 'g'), 'texto',
          left(coalesce(nullif(btrim(p_body), ''), '[mensagem sem texto]'), 4096),
          'recebida', coalesce(p_at, now()), p_provider_id, null)
  on conflict (provider_message_id) do nothing
  returning id into v_id;
  if v_id is not null and v_driver is not null and v_word in ('sair', 'parar', 'pare', 'stop', 'cancelar') then
    update public.drivers set whatsapp_opt_out_at = coalesce(whatsapp_opt_out_at, now()) where id = v_driver;
  end if;
  return v_id;
end;
$$;

-- Contratos: o modelo precisa ser da mesma locadora da locação (a função lê o Storage,
-- por isso continua com o dono original; a locação já vem filtrada por lock_rental).
create or replace function public.contract_register_generated(p_rental uuid, p_version_id uuid, p_version integer, p_template uuid, p_data jsonb, p_path text, p_sha256 text, p_size integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r public.rentals := private.lock_rental(p_rental);
  t public.contract_templates;
  c public.contracts;
  cur public.contract_versions;
  v_next integer;
begin
  if r.tenant_id is distinct from private.current_tenant_id() then
    raise exception 'Locação não encontrada.' using errcode = 'P0002';
  end if;
  if r.status in ('encerrada', 'cancelada') then
    raise exception 'Locação encerrada ou cancelada não recebe novo contrato.' using errcode = 'P0001';
  end if;
  select * into t from public.contract_templates where id = p_template and tenant_id = r.tenant_id;
  if not found or t.published_at is null then
    raise exception 'Modelo de contrato não publicado.' using errcode = 'P0001';
  end if;
  if t.kind is distinct from r.contract_kind then
    raise exception 'O modelo escolhido não corresponde ao tipo de contrato da locação.' using errcode = 'P0001';
  end if;
  if p_version_id is null or p_path is distinct from (r.id::text || '/' || p_version_id::text || '/original.pdf') then
    raise exception 'Caminho do arquivo do contrato inválido.' using errcode = '22023';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_size is null or p_size <= 0 then
    raise exception 'Hash ou tamanho do arquivo inválido.' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Dados do contrato inválidos.' using errcode = '22023';
  end if;
  if exists (select 1 from public.contracts where rental_id = r.id and status = 'assinado') then
    raise exception 'Já existe contrato assinado para esta locação. Cancele-o antes de gerar uma nova versão.'
      using errcode = 'P0001';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'contracts' and name = p_path) then
    raise exception 'O arquivo do contrato não foi encontrado no armazenamento.' using errcode = 'P0002';
  end if;

  select * into c from public.contracts where rental_id = r.id for update;
  if not found then
    insert into public.contracts (tenant_id, number, rental_id, driver_id, vehicle_id) values (r.tenant_id, r.number, r.id, r.driver_id, r.vehicle_id)
    returning * into c;
  end if;

  if c.current_version_id is not null then
    select * into cur from public.contract_versions where id = c.current_version_id for update;
    if cur.status = 'assinado' then
      raise exception 'Já existe contrato assinado para esta locação. Cancele-o antes de gerar uma nova versão.'
        using errcode = 'P0001';
    end if;
  end if;

  select coalesce(max(version), 0) + 1 into v_next from public.contract_versions where contract_id = c.id;
  if p_version is distinct from v_next then
    raise exception 'Outra versão do contrato foi gerada ao mesmo tempo. Atualize a página e tente novamente.' using errcode = '40001';
  end if;
  insert into public.contract_versions (tenant_id, id, contract_id, version, template_id, data)
  values (r.tenant_id, p_version_id, c.id, v_next, t.id, p_data);
  insert into public.contract_documents (tenant_id, version_id, kind, storage_path, sha256, size_bytes, file_name)
  values (r.tenant_id, p_version_id, 'original', p_path, p_sha256, p_size,
          private.contract_number(c.number) || '-v' || v_next || '.pdf');

  if cur.id is not null and cur.status in ('gerado', 'enviado_whatsapp', 'aguardando_assinatura') then
    update public.contract_versions
       set status = 'substituido', superseded_at = now(), superseded_by = p_version_id
     where id = cur.id;
  end if;

  update public.contracts set current_version_id = p_version_id, driver_id = r.driver_id, vehicle_id = r.vehicle_id
   where id = c.id;
  perform private.contract_set_status(p_version_id, 'gerado');
  perform private.log_rental_event(r.id, 'contrato',
    format('Contrato %s versão %s gerado (modelo v%s)%s.', private.contract_number(c.number), v_next, t.version,
      case when cur.id is not null and cur.status in ('gerado', 'enviado_whatsapp', 'aguardando_assinatura')
           then format('; substitui a versão %s', cur.version) else '' end),
    jsonb_build_object('contract_id', c.id, 'version_id', p_version_id, 'version', v_next, 'sha256', p_sha256));
  return p_version_id;
end;
$function$;

create or replace function public.contract_register_signed(p_version uuid, p_path text, p_sha256 text, p_size integer, p_file_name text, p_signed_on date, p_signature_detected boolean, p_confirmed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v public.contract_versions := private.lock_contract_version(p_version);
  c public.contracts;
  v_original text;
begin
  if v.tenant_id is distinct from private.current_tenant_id() then
    raise exception 'Contrato não encontrado.' using errcode = 'P0002';
  end if;
  if v.status not in ('gerado', 'enviado_whatsapp', 'aguardando_assinatura') then
    raise exception 'Esta versão do contrato não aguarda assinatura.' using errcode = 'P0001';
  end if;
  if p_confirmed is not true then
    raise exception 'Confirme que conferiu a assinatura do documento antes de registrá-lo.' using errcode = '22023';
  end if;
  select * into c from public.contracts where id = v.contract_id;
  if p_path is null or p_path not like (c.rental_id::text || '/' || v.id::text || '/assinado-%') or p_path !~ '\.pdf$' then
    raise exception 'Caminho do arquivo assinado inválido.' using errcode = '22023';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_size is null or p_size <= 0 then
    raise exception 'Hash ou tamanho do arquivo inválido.' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'contracts' and name = p_path) then
    raise exception 'O arquivo assinado não foi encontrado no armazenamento.' using errcode = 'P0002';
  end if;
  select sha256 into v_original from public.contract_documents where version_id = v.id and kind = 'original';
  if v_original = p_sha256 then
    raise exception 'O arquivo enviado é idêntico ao original gerado: ele não contém assinatura.' using errcode = '23514';
  end if;
  if p_signed_on is null or p_signed_on > private.today_br() or p_signed_on < (v.generated_at at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data da assinatura deve estar entre a geração do contrato e hoje.' using errcode = '22023';
  end if;

  insert into public.contract_documents (tenant_id, version_id, kind, storage_path, sha256, size_bytes, file_name)
  values (v.tenant_id, v.id, 'assinado', p_path, p_sha256, p_size, left(nullif(btrim(p_file_name), ''), 255));
  update public.contract_versions
     set signed_on = p_signed_on, signed_at = now(), signed_registered_by = auth.uid(), signature_detected = p_signature_detected
   where id = v.id;
  perform private.contract_set_status(v.id, 'assinado');
  perform private.log_rental_event(c.rental_id, 'contrato',
    format('Contrato %s v%s assinado em %s; PDF assinado registrado (SHA-256 %s…).',
      private.contract_number(c.number), v.version, to_char(p_signed_on, 'DD/MM/YYYY'), left(p_sha256, 12)),
    jsonb_build_object('version_id', v.id, 'sha256', p_sha256, 'signature_detected', p_signature_detected));
end;
$function$;

-- Versão do modelo de contrato: sequência própria de cada locadora.
CREATE OR REPLACE FUNCTION private.guard_contract_template()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  c jsonb;
  v_min_title integer;
begin
  if tg_op = 'INSERT' then
    new.version := coalesce((select max(version) from public.contract_templates where tenant_id = new.tenant_id), 0) + 1;
    new.published_at := null;
    new.published_by := null;
    new.is_current := false;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.version := old.version;
    new.kind := old.kind;
    new.layout := old.layout;
    new.updated_by := coalesce((select auth.uid()), old.updated_by);
    if old.published_at is not null then
      -- Só a publicação (RPC) mexe em is_current; conteúdo publicado é imutável.
      if coalesce(current_setting('vetta.template_publish', true), '') <> 'on'
         or (new.name, new.clauses, new.notes, new.legal_reviewed, new.published_at, new.published_by)
            is distinct from (old.name, old.clauses, old.notes, old.legal_reviewed, old.published_at, old.published_by) then
        raise exception 'Modelo publicado não pode ser alterado. Crie uma nova versão.' using errcode = 'P0001';
      end if;
    elsif coalesce(current_setting('vetta.template_publish', true), '') <> 'on'
          and (new.published_at, new.published_by, new.is_current) is distinct from (old.published_at, old.published_by, old.is_current) then
      raise exception 'Use a ação de publicar o modelo.' using errcode = 'P0001';
    end if;
  end if;

  -- Layout 'secoes': o preâmbulo é uma seção sem título.
  v_min_title := case when new.layout = 'secoes' then 0 else 2 end;
  if jsonb_typeof(new.clauses) <> 'array' or jsonb_array_length(new.clauses) not between 1 and 60 then
    raise exception 'O modelo precisa ter de 1 a 60 cláusulas.' using errcode = '23514';
  end if;
  for c in select value from jsonb_array_elements(new.clauses) loop
    -- coalesce: chave ausente dá null, e "null <> 'string'" não é verdadeiro.
    if coalesce(jsonb_typeof(c), '') <> 'object' or coalesce(jsonb_typeof(c -> 'title'), '') <> 'string'
       or coalesce(jsonb_typeof(c -> 'text'), '') <> 'string'
       or char_length(btrim(c ->> 'title')) not between v_min_title and 150 or char_length(btrim(c ->> 'text')) not between 2 and 10000 then
      raise exception 'Cada cláusula precisa de título (até 150 caracteres) e texto (até 10.000).' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 9. Dados iniciais de cada nova locadora
-- -----------------------------------------------------------------------------

create table private.default_vehicle_types (
  name text not null, description text, base_kind public.vehicle_base_kind not null, sort_order smallint not null
);
insert into private.default_vehicle_types values
  ('Veículo de passeio', 'Carros de passeio para motoristas de aplicativo.', 'carro', 10),
  ('Moto', 'Motocicletas para entregas e mototáxi por aplicativo.', 'moto', 20),
  ('Veículo utilitário', 'Vans, furgões e picapes para entregas.', 'utilitario', 30);

create table private.default_maintenance_categories (
  name text not null, description text, kind public.maintenance_kind not null, interval_km integer, interval_months smallint
);
insert into private.default_maintenance_categories values
  ('Troca de óleo', 'Óleo do motor e filtro de óleo.', 'preventiva', 10000, 6),
  ('Filtros', 'Filtros de ar, combustível e cabine.', 'preventiva', 10000, 12),
  ('Pneus', 'Substituição e rodízio de pneus.', 'preventiva', 40000, null),
  ('Alinhamento', 'Alinhamento da direção.', 'preventiva', 10000, null),
  ('Balanceamento', 'Balanceamento das rodas.', 'preventiva', 10000, null),
  ('Freios', 'Pastilhas, discos, lonas e fluido de freio.', 'corretiva', null, null),
  ('Suspensão', 'Amortecedores, molas, buchas e pivôs.', 'corretiva', null, null),
  ('Bateria', 'Substituição ou recarga da bateria.', 'corretiva', null, null),
  ('Motor', 'Reparos no motor.', 'corretiva', null, null),
  ('Câmbio', 'Embreagem, câmbio e transmissão.', 'corretiva', null, null),
  ('Ar-condicionado', 'Carga de gás, higienização e reparos.', 'corretiva', null, null),
  ('Funilaria', 'Reparos de lataria.', 'corretiva', null, null),
  ('Pintura', 'Pintura e polimento.', 'corretiva', null, null),
  ('Elétrica', 'Sistema elétrico, iluminação e eletrônica.', 'corretiva', null, null),
  ('Revisão preventiva', 'Revisão periódica do fabricante.', 'preventiva', 10000, 12),
  ('Revisão corretiva', 'Diagnóstico e reparos diversos.', 'corretiva', null, null),
  ('Lavagem', 'Lavagem e higienização.', 'preventiva', null, null),
  ('Outros', 'Despesas não classificadas.', 'corretiva', null, null),
  ('Kit relação', 'Corrente, coroa e pinhão (motos).', 'preventiva', 15000, null);

-- Modelos de contrato padrão: a última versão de cada tipo criada pelas migrations
-- (created_by nulo), sem as edições que a Vetta fez depois.
create table private.default_contract_templates (
  name text not null, kind public.contract_kind not null, layout text not null, clauses jsonb not null, notes text
);
insert into private.default_contract_templates (name, kind, layout, clauses, notes)
select distinct on (kind) name, kind, layout, clauses, notes
  from public.contract_templates
 where created_by is null
 order by kind, version desc;

revoke all on private.default_vehicle_types, private.default_maintenance_categories, private.default_contract_templates from rt_definer;

create or replace function private.tenant_bootstrap(p_tenant uuid, p_name text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous text := current_setting('app.tenant_id', true);
begin
  -- Gatilhos (auditoria) que rodam como rt_definer enxergam só a locadora nova.
  perform set_config('app.tenant_id', p_tenant::text, true);
  insert into public.company_settings (tenant_id, id, trade_name, email)
  values (p_tenant, 1, left(btrim(p_name), 120), nullif(lower(btrim(p_email)), ''))
  on conflict (tenant_id) do nothing;
  insert into public.vehicle_types (tenant_id, name, description, base_kind, sort_order)
  select p_tenant, name, description, base_kind, sort_order from private.default_vehicle_types;
  insert into public.maintenance_categories (tenant_id, name, description, kind, interval_km, interval_months)
  select p_tenant, name, description, kind, interval_km, interval_months from private.default_maintenance_categories;
  -- O gatilho numera e cria como rascunho; a publicação usa a mesma chave da RPC de publicar.
  insert into public.contract_templates (tenant_id, name, kind, layout, clauses, notes)
  select p_tenant, name, kind, layout, clauses, notes from private.default_contract_templates order by kind;
  perform set_config('vetta.template_publish', 'on', true);
  update public.contract_templates set published_at = now(), is_current = true where tenant_id = p_tenant;
  perform set_config('vetta.template_publish', '', true);
  perform set_config('app.tenant_id', coalesce(v_previous, ''), true);
end;
$$;

revoke all on function private.tenant_bootstrap(uuid, text, text) from public;

-- -----------------------------------------------------------------------------
-- 10. Cadastro de nova locadora (chamado pelo servidor com a service role)
-- -----------------------------------------------------------------------------

create or replace function public.tenant_signup(p_name text, p_email text, p_ip_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
  v_trial smallint;
begin
  if char_length(v_name) not between 2 and 120 then
    raise exception 'Informe o nome da locadora (2 a 120 caracteres).' using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'E-mail inválido.' using errcode = '22023';
  end if;
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Origem do cadastro inválida.' using errcode = '22023';
  end if;
  delete from private.signup_attempts where created_at < now() - interval '1 day';
  if (select count(*) from private.signup_attempts where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Muitos cadastros a partir desta conexão. Tente novamente mais tarde.' using errcode = 'RT429';
  end if;
  insert into private.signup_attempts (ip_hash) values (p_ip_hash);
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Este e-mail já tem cadastro. Entre ou recupere a senha.' using errcode = 'RT409';
  end if;

  select trial_days into v_trial from public.platform_settings where id = 1;
  insert into public.tenants (name, owner_email, trial_ends_at, signup_source)
  values (v_name, v_email, now() + make_interval(days => coalesce(v_trial, 7)), 'cadastro')
  returning id into v_id;
  perform private.tenant_bootstrap(v_id, v_name, v_email);
  return v_id;
end;
$$;

-- Desfaz um cadastro cujo usuário não chegou a ser criado no Auth.
create or replace function public.tenant_signup_abort(p_tenant uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.tenants t
   where t.id = p_tenant and t.signup_source = 'cadastro'
     and not exists (select 1 from public.profiles p where p.tenant_id = t.id)
$$;

revoke all on function public.tenant_signup(text, text, text), public.tenant_signup_abort(uuid) from public, anon, authenticated;
grant execute on function public.tenant_signup(text, text, text), public.tenant_signup_abort(uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 11. Assinatura vista pela locadora
-- -----------------------------------------------------------------------------

-- Mensalidade = preço por veículo × veículos cadastrados (sem os excluídos e os vendidos), mínimo de 1.
-- Usadas só dentro das funções da plataforma e de my_subscription (dono postgres).
create or replace function private.tenant_billable_vehicles(p_tenant uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer from public.vehicles v
   where v.tenant_id = p_tenant and v.deleted_at is null and v.status <> 'vendido'
$$;

create or replace function private.tenant_monthly_price(t public.tenants, s public.platform_settings)
returns numeric
language sql
stable
set search_path = ''
as $$
  select round(coalesce(t.price_per_vehicle, s.price_per_vehicle) * greatest(private.tenant_billable_vehicles(t.id), 1), 2)
$$;

revoke all on function private.tenant_billable_vehicles(uuid), private.tenant_monthly_price(public.tenants, public.platform_settings)
  from public;

create or replace function public.my_subscription()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.profiles;
  t public.tenants;
  s public.platform_settings;
  v_state text;
begin
  select * into p from public.profiles where id = (select auth.uid()) and active;
  if p.tenant_id is null then
    return null;
  end if;
  select * into t from public.tenants where id = p.tenant_id;
  select * into s from public.platform_settings where id = 1;
  v_state := private.tenant_state(t, s.grace_days);
  return jsonb_build_object(
    'tenant_id', t.id,
    'tenant_name', t.name,
    'state', v_state,
    'has_access', private.tenant_state_allows(v_state),
    'trial_ends_at', t.trial_ends_at,
    'paid_until', t.paid_until,
    'grace_days', s.grace_days,
    'blocks_on', case when t.paid_until is not null then t.paid_until + s.grace_days + 1 end,
    'monthly_price', private.tenant_monthly_price(t, s),
    'price_per_vehicle', coalesce(t.price_per_vehicle, s.price_per_vehicle),
    'billable_vehicles', private.tenant_billable_vehicles(t.id),
    'billing_exempt', t.billing_exempt,
    'suspended_reason', case when t.suspended_at is not null then t.suspended_reason end,
    'payment_instructions', s.payment_instructions,
    'contact_email', s.contact_email,
    'contact_whatsapp', s.contact_whatsapp,
    'is_admin', p.role = 'admin'
  );
end;
$$;

-- Preço e dias de teste para a página pública.
create or replace function public.platform_public_info()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('price_per_vehicle', s.price_per_vehicle, 'trial_days', s.trial_days)
    from public.platform_settings s where s.id = 1
$$;

-- O usuário é administrador da plataforma? (para levar ao painel certo depois do login)
create or replace function public.am_platform_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.is_platform_admin()
$$;
revoke all on function public.am_platform_admin() from public;
grant execute on function public.am_platform_admin() to authenticated;

revoke all on function public.my_subscription(), public.platform_public_info() from public;
grant execute on function public.my_subscription() to authenticated;
grant execute on function public.platform_public_info() to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 12. Painel da plataforma (adm@rodatrampo.com)
-- -----------------------------------------------------------------------------

create or replace function private.require_platform_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Acesso restrito à administração do Rodatrampo.' using errcode = '42501';
  end if;
end;
$$;

-- Vencimentos mensais ainda não pagos de uma locadora, de p_from até p_to.
create or replace function private.tenant_due_dates(p_paid_until date, p_from date, p_to date)
returns setof date
language sql
immutable
set search_path = ''
as $$
  select d::date
    from generate_series((p_paid_until + 1)::timestamp, p_to::timestamp, interval '1 month') d
   where p_paid_until is not null and d::date >= p_from
$$;

create or replace function public.platform_tenants()
returns table (
  id uuid, name text, owner_email text, created_at timestamptz, last_sign_in_at timestamptz, state text,
  trial_ends_at timestamptz, paid_until date, monthly_price numeric, price_per_vehicle numeric, custom_price boolean, billing_exempt boolean,
  users integer, vehicles integer, drivers integer, active_rentals integer, rentals integer,
  overdue_amount numeric, last_payment_on date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  s public.platform_settings;
begin
  perform private.require_platform_admin();
  select * into s from public.platform_settings where id = 1;
  return query
  select t.id, t.name, t.owner_email, t.created_at,
         (select max(u.last_sign_in_at) from auth.users u join public.profiles p on p.id = u.id where p.tenant_id = t.id),
         private.tenant_state(t, s.grace_days),
         t.trial_ends_at, t.paid_until, private.tenant_monthly_price(t, s), coalesce(t.price_per_vehicle, s.price_per_vehicle),
         t.price_per_vehicle is not null, t.billing_exempt,
         (select count(*)::integer from public.profiles p where p.tenant_id = t.id and p.active),
         (select count(*)::integer from public.vehicles v where v.tenant_id = t.id and v.deleted_at is null),
         (select count(*)::integer from public.drivers d where d.tenant_id = t.id and d.deleted_at is null),
         (select count(*)::integer from public.rentals r where r.tenant_id = t.id and r.status = 'ativa'),
         (select count(*)::integer from public.rentals r where r.tenant_id = t.id),
         case when t.billing_exempt or t.suspended_at is not null then 0::numeric
              else private.tenant_monthly_price(t, s)
                   * (select count(*) from private.tenant_due_dates(t.paid_until, t.paid_until + 1, private.today_br())) end,
         (select max(tp.paid_on) from public.tenant_payments tp where tp.tenant_id = t.id and tp.reversed_at is null)
    from public.tenants t
   order by t.created_at desc;
end;
$$;

create or replace function public.platform_overview(p_months integer default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.platform_settings;
  v_today date := private.today_br();
  v_month date := date_trunc('month', private.today_br())::date;
  v_horizon integer := least(greatest(coalesce(p_months, 6), 1), 24);
  v jsonb;
begin
  perform private.require_platform_admin();
  select * into s from public.platform_settings where id = 1;

  with t as (
    select t.*, private.tenant_state(t, s.grace_days) as state, private.tenant_monthly_price(t, s) as price
      from public.tenants t
  ),
  months as (
    select generate_series(v_month, (v_month + make_interval(months => v_horizon - 1))::date, interval '1 month')::date as m
  ),
  forecast as (
    select m.m,
           -- Renovações das locadoras pagantes (em dia ou dentro da tolerância) que vencem no mês, a partir de hoje.
           coalesce((select sum(t.price) from t
                       cross join lateral private.tenant_due_dates(t.paid_until, greatest(m.m, v_today), (m.m + interval '1 month - 1 day')::date) d
                      where t.state in ('em_dia', 'atrasada')), 0) as renewals,
           -- Locadoras em teste cujo período gratuito termina no mês (receita potencial).
           coalesce((select sum(t.price) from t
                      where t.state = 'teste'
                        and (t.trial_ends_at at time zone 'America/Sao_Paulo')::date between m.m and (m.m + interval '1 month - 1 day')::date), 0) as trials
      from months m
  ),
  received as (
    select date_trunc('month', g)::date as m,
           coalesce((select sum(tp.amount) from public.tenant_payments tp
                      where tp.reversed_at is null and date_trunc('month', tp.paid_on) = date_trunc('month', g)), 0) as amount
      from generate_series((v_month - interval '11 months')::date, v_month, interval '1 month') g
  )
  select jsonb_build_object(
    'today', v_today,
    'grace_days', s.grace_days,
    'default_price', s.price_per_vehicle,
    'tenants', (select count(*) from t),
    'by_state', (select coalesce(jsonb_object_agg(state, n), '{}'::jsonb) from (select state, count(*) n from t group by state) x),
    'mrr', (select coalesce(sum(price), 0) from t where state in ('em_dia', 'atrasada')),
    'trial_pipeline', (select coalesce(sum(price), 0) from t where state = 'teste'),
    'overdue_amount', (select coalesce(sum(t.price * (select count(*) from private.tenant_due_dates(t.paid_until, t.paid_until + 1, v_today))), 0)
                         from t where state in ('atrasada', 'bloqueada')),
    'overdue_tenants', (select count(*) from t where state in ('atrasada', 'bloqueada')),
    'received_month', (select amount from received where m = v_month),
    'received_12m', (select coalesce(sum(amount), 0) from received),
    'received_series', (select jsonb_agg(jsonb_build_object('month', m, 'amount', amount) order by m) from received),
    'forecast', (select jsonb_agg(jsonb_build_object('month', m, 'renewals', renewals, 'trials', trials) order by m) from forecast),
    'trials_ending', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'trial_ends_at', trial_ends_at) order by trial_ends_at), '[]'::jsonb)
                        from t where state = 'teste' and trial_ends_at < now() + interval '3 days'),
    'due_soon', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'paid_until', paid_until, 'price', price) order by paid_until), '[]'::jsonb)
                   from t where state = 'em_dia' and paid_until <= v_today + 7),
    'signups_30d', (select count(*) from t where created_at > now() - interval '30 days' and signup_source = 'cadastro')
  ) into v;
  return v;
end;
$$;

create or replace function public.platform_tenant(p_tenant uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.platform_settings;
  t public.tenants;
begin
  perform private.require_platform_admin();
  select * into s from public.platform_settings where id = 1;
  select * into t from public.tenants where id = p_tenant;
  if not found then
    return null;
  end if;
  return to_jsonb(t) || jsonb_build_object(
    'state', private.tenant_state(t, s.grace_days),
    'effective_price', private.tenant_monthly_price(t, s),
    'price_per_vehicle', coalesce(t.price_per_vehicle, s.price_per_vehicle),
    'default_price', s.price_per_vehicle,
    'billable_vehicles', private.tenant_billable_vehicles(t.id),
    'grace_days', s.grace_days,
    'counts', jsonb_build_object(
      'vehicles', (select count(*) from public.vehicles v where v.tenant_id = t.id and v.deleted_at is null),
      'drivers', (select count(*) from public.drivers d where d.tenant_id = t.id and d.deleted_at is null),
      'active_rentals', (select count(*) from public.rentals r where r.tenant_id = t.id and r.status = 'ativa'),
      'rentals', (select count(*) from public.rentals r where r.tenant_id = t.id),
      'contracts', (select count(*) from public.contracts c where c.tenant_id = t.id),
      'inspections', (select count(*) from public.inspections i where i.tenant_id = t.id),
      'messages_30d', (select count(*) from public.messages m where m.tenant_id = t.id and m.created_at > now() - interval '30 days'),
      'simulations', (select count(*) from public.rental_simulations rs where rs.tenant_id = t.id)
    ),
    'users', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'email', p.email, 'role', p.role,
                                                           'active', p.active, 'last_sign_in_at', u.last_sign_in_at) order by p.created_at), '[]'::jsonb)
                from public.profiles p left join auth.users u on u.id = p.id where p.tenant_id = t.id),
    'payments', (select coalesce(jsonb_agg(to_jsonb(tp) order by tp.paid_on desc, tp.created_at desc), '[]'::jsonb)
                   from public.tenant_payments tp where tp.tenant_id = t.id)
  );
end;
$$;

create or replace function private.platform_log(p_action text, p_tenant uuid, p_context jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (tenant_id, actor_id, actor_email, action, table_name, record_id, context)
  values (null, (select auth.uid()), (select auth.jwt() ->> 'email'), p_action, 'tenants', p_tenant::text, p_context)
$$;

create or replace function public.platform_record_payment(
  p_tenant uuid, p_amount numeric, p_paid_on date, p_months integer,
  p_period_start date default null, p_method text default 'pix', p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.platform_settings;
  t public.tenants;
  v_start date;
  v_end date;
  v_id uuid;
  v_today date := private.today_br();
begin
  perform private.require_platform_admin();
  select * into s from public.platform_settings where id = 1;
  select * into t from public.tenants where id = p_tenant for update;
  if not found then
    raise exception 'Locadora não encontrada.' using errcode = 'P0002';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Informe o valor pago.' using errcode = '22023';
  end if;
  if p_months is null or p_months not between 1 and 24 then
    raise exception 'O pagamento cobre de 1 a 24 meses.' using errcode = '22023';
  end if;
  if p_paid_on is null or p_paid_on > v_today then
    raise exception 'A data do pagamento não pode ser futura.' using errcode = '22023';
  end if;
  -- Início do período: continua de onde o anterior parou (se ainda dentro da tolerância);
  -- primeiro pagamento durante o teste começa quando o teste termina; atraso longo recomeça hoje.
  v_start := coalesce(p_period_start, case
    when t.paid_until is null then greatest(v_today, (t.trial_ends_at at time zone 'America/Sao_Paulo')::date)
    when t.paid_until + 1 >= v_today - s.grace_days then t.paid_until + 1
    else v_today end);
  v_end := (v_start + make_interval(months => p_months))::date - 1;

  insert into public.tenant_payments (tenant_id, amount, paid_on, months, period_start, period_end, method, notes, created_by)
  values (t.id, round(p_amount, 2), p_paid_on, p_months, v_start, v_end, coalesce(p_method, 'pix'), nullif(btrim(p_notes), ''), auth.uid())
  returning id into v_id;
  update public.tenants set paid_until = greatest(coalesce(paid_until, v_end), v_end) where id = t.id;
  perform private.platform_log('platform.payment', t.id,
    jsonb_build_object('payment_id', v_id, 'amount', p_amount, 'period_start', v_start, 'period_end', v_end));
  return v_id;
end;
$$;

create or replace function public.platform_payment_reverse(p_payment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tp public.tenant_payments;
begin
  perform private.require_platform_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Informe o motivo do estorno.' using errcode = '22023';
  end if;
  select * into tp from public.tenant_payments where id = p_payment for update;
  if not found or tp.reversed_at is not null then
    raise exception 'Pagamento não encontrado ou já estornado.' using errcode = 'P0002';
  end if;
  update public.tenant_payments set reversed_at = now(), reversed_by = auth.uid(), reversal_reason = btrim(p_reason) where id = tp.id;
  update public.tenants
     set paid_until = (select max(period_end) from public.tenant_payments where tenant_id = tp.tenant_id and reversed_at is null)
   where id = tp.tenant_id;
  perform private.platform_log('platform.payment_reverse', tp.tenant_id, jsonb_build_object('payment_id', tp.id, 'reason', p_reason));
end;
$$;

create or replace function public.platform_tenant_update(
  p_tenant uuid, p_name text, p_price_per_vehicle numeric, p_trial_ends_at timestamptz, p_billing_exempt boolean, p_notes text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 120 then
    raise exception 'Informe o nome da locadora (2 a 120 caracteres).' using errcode = '22023';
  end if;
  if p_price_per_vehicle is not null and p_price_per_vehicle < 0 then
    raise exception 'Preço inválido.' using errcode = '22023';
  end if;
  if p_trial_ends_at is null then
    raise exception 'Informe o fim do período de teste.' using errcode = '22023';
  end if;
  update public.tenants
     set name = btrim(p_name), price_per_vehicle = p_price_per_vehicle, trial_ends_at = p_trial_ends_at,
         billing_exempt = coalesce(p_billing_exempt, false), notes = nullif(btrim(p_notes), '')
   where id = p_tenant;
  if not found then
    raise exception 'Locadora não encontrada.' using errcode = 'P0002';
  end if;
  perform private.platform_log('platform.tenant_update', p_tenant,
    jsonb_build_object('price_per_vehicle', p_price_per_vehicle, 'trial_ends_at', p_trial_ends_at, 'billing_exempt', p_billing_exempt));
end;
$$;

create or replace function public.platform_tenant_suspend(p_tenant uuid, p_suspend boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_suspend and char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Informe o motivo da suspensão.' using errcode = '22023';
  end if;
  update public.tenants
     set suspended_at = case when p_suspend then coalesce(suspended_at, now()) end,
         suspended_reason = case when p_suspend then btrim(p_reason) end
   where id = p_tenant;
  if not found then
    raise exception 'Locadora não encontrada.' using errcode = 'P0002';
  end if;
  perform private.platform_log(case when p_suspend then 'platform.suspend' else 'platform.reactivate' end, p_tenant,
    jsonb_build_object('reason', p_reason));
end;
$$;

create or replace function public.platform_settings_get()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.is_platform_admin() then to_jsonb(s) end from public.platform_settings s where s.id = 1
$$;

create or replace function public.platform_settings_update(
  p_price_per_vehicle numeric, p_trial_days integer, p_grace_days integer,
  p_payment_instructions text, p_contact_email text, p_contact_whatsapp text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  update public.platform_settings
     set price_per_vehicle = p_price_per_vehicle, trial_days = p_trial_days, grace_days = p_grace_days,
         payment_instructions = nullif(btrim(p_payment_instructions), ''),
         contact_email = nullif(lower(btrim(p_contact_email)), ''),
         contact_whatsapp = nullif(btrim(p_contact_whatsapp), ''),
         updated_at = now(), updated_by = auth.uid()
   where id = 1;
  perform private.platform_log('platform.settings', null,
    jsonb_build_object('price_per_vehicle', p_price_per_vehicle, 'trial_days', p_trial_days, 'grace_days', p_grace_days));
end;
$$;

revoke all on function
  private.require_platform_admin(), private.tenant_due_dates(date, date, date), private.platform_log(text, uuid, jsonb),
  public.platform_tenants(), public.platform_overview(integer), public.platform_tenant(uuid),
  public.platform_record_payment(uuid, numeric, date, integer, date, text, text), public.platform_payment_reverse(uuid, text),
  public.platform_tenant_update(uuid, text, numeric, timestamptz, boolean, text), public.platform_tenant_suspend(uuid, boolean, text),
  public.platform_settings_get(), public.platform_settings_update(numeric, integer, integer, text, text, text)
from public, anon;
grant execute on function
  public.platform_tenants(), public.platform_overview(integer), public.platform_tenant(uuid),
  public.platform_record_payment(uuid, numeric, date, integer, date, text, text), public.platform_payment_reverse(uuid, text),
  public.platform_tenant_update(uuid, text, numeric, timestamptz, boolean, text), public.platform_tenant_suspend(uuid, boolean, text),
  public.platform_settings_get(), public.platform_settings_update(numeric, integer, integer, text, text, text)
to authenticated;

-- -----------------------------------------------------------------------------
-- 13. Funções SECURITY DEFINER passam a respeitar a RLS (dono rt_definer)
-- -----------------------------------------------------------------------------

-- Continuam com o dono original (ignoram a RLS) apenas as que precisam:
-- identificação do usuário/tenant, gatilhos do Auth, Storage/Vault/pg_net, numeração,
-- cadastro e painel da plataforma. Cada uma confere o tenant explicitamente.
create or replace function private.definer_owner_exempt(p_schema text, p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_name like 'platform\_%'
      or (p_schema = 'private' and p_name in (
            'current_app_role', 'has_role', 'is_staff', 'current_tenant_id', 'profile_tenant_id', 'tenant_has_access', 'tenant_exists',
            'is_platform_admin', 'require_platform_admin', 'handle_new_user', 'sync_user_role', 'sync_user_email',
            'guard_profile_update', 'meta_tenant', 'next_tenant_number', 'assign_tenant_number', 'tenant_bootstrap',
            'messaging_tick', 'expense_recurrences_fill_all', 'platform_log'))
      or (p_schema = 'public' and p_name in (
            'contract_register_generated', 'contract_register_signed', 'messaging_set_dispatcher', 'brand_logo_path',
            'tenant_signup', 'tenant_signup_abort', 'my_subscription', 'platform_public_info'))
$$;

-- Reaplicar ao fim de toda migration que criar função SECURITY DEFINER (o teste pgTAP 18 confere).
create or replace function private.assign_definer_owner()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname in ('public', 'private')
       and p.prosecdef
       and p.proowner <> 'rt_definer'::regrole
       and not private.definer_owner_exempt(ns.nspname, p.proname)
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s owner to rt_definer', r.sig);
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function private.assign_definer_owner(), private.definer_owner_exempt(text, text) from public;

grant execute on all functions in schema public, private to rt_definer;
select private.assign_definer_owner();
