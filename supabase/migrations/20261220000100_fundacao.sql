-- =============================================================================
-- Vetta Locações — Fase 1: fundação
-- Perfis e papéis, configurações da empresa, auditoria, notificações e storage.
--
-- Convenções adotadas em todas as migrations:
--   * PK uuid (gen_random_uuid()), created_at / updated_at em timestamptz.
--   * Toda tabela de dados privados tem RLS habilitado. Políticas valem apenas
--     para o papel `authenticated`; `anon` não recebe privilégio algum.
--   * Funções auxiliares de segurança ficam no schema `private`, que não é
--     exposto pela API (PostgREST).
--   * Datas de negócio ("hoje", vencimentos) são calculadas no fuso
--     America/Sao_Paulo via private.today_br(), nunca pelo fuso da sessão.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Utilitários
-- -----------------------------------------------------------------------------

create or replace function private.today_br()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Papéis e perfis
-- -----------------------------------------------------------------------------

create type public.app_role as enum ('admin', 'gerente', 'operador');

comment on type public.app_role is
  'admin: acesso total. gerente: frota, motoristas, locações, manutenção e financeiro. '
  'operador: cadastros e operações, sem configurações financeiras/administrativas.';

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null check (char_length(btrim(full_name)) between 2 and 120),
  email       text not null,
  phone       text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  role        public.app_role not null default 'operador',
  active      boolean not null default true,
  avatar_path text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.profiles is 'Usuários internos do sistema (1:1 com auth.users). Senhas ficam apenas no Supabase Auth.';
comment on column public.profiles.phone is 'Formato E.164, ex.: +5511987654321.';

create unique index profiles_email_key on public.profiles (lower(email));
create index profiles_role_idx on public.profiles (role) where active;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- Papel do usuário autenticado (null se inativo ou sem perfil).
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
$$;

create or replace function private.has_role(variadic roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_app_role() = any (roles), false)
$$;

-- Usuário interno ativo (qualquer papel).
create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.current_app_role() is not null
$$;

revoke all on function private.current_app_role() from public;
revoke all on function private.has_role(public.app_role[]) from public;
revoke all on function private.is_staff() from public;
grant execute on function private.current_app_role() to authenticated, service_role;
grant execute on function private.has_role(public.app_role[]) to authenticated, service_role;
grant execute on function private.is_staff() to authenticated, service_role;
grant execute on function private.today_br() to authenticated, service_role;

-- Cria o perfil quando um usuário é criado no Auth.
-- O papel vem de raw_app_meta_data (só a service role consegue definir),
-- nunca de raw_user_meta_data (editável pelo próprio usuário).
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := 'operador';
  v_name text;
begin
  if new.raw_app_meta_data ? 'role'
     and new.raw_app_meta_data ->> 'role' in ('admin', 'gerente', 'operador') then
    v_role := (new.raw_app_meta_data ->> 'role')::public.app_role;
  end if;

  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if v_name is null or char_length(v_name) < 2 then
    v_name := split_part(new.email, '@', 1);
  end if;

  insert into public.profiles (id, full_name, email, role)
  values (new.id, left(v_name, 120), new.email, v_role);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- O GoTrue grava o app_metadata personalizado num UPDATE logo após o INSERT;
-- por isso o papel também é sincronizado quando a chave `role` muda.
-- Só a service role altera app_metadata. Mudanças de papel feitas pela tela de
-- usuários (direto em profiles) não são sobrescritas, pois só reagimos quando
-- o próprio valor de app_metadata.role muda.
create or replace function private.sync_user_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.raw_app_meta_data ->> 'role' in ('admin', 'gerente', 'operador') then
    update public.profiles
       set role = (new.raw_app_meta_data ->> 'role')::public.app_role
     where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_role_changed
  after update of raw_app_meta_data on auth.users
  for each row
  when (old.raw_app_meta_data ->> 'role' is distinct from new.raw_app_meta_data ->> 'role')
  execute function private.sync_user_role();

create or replace function private.sync_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.sync_user_email();

-- Proteções de colunas do perfil:
--   * só administradores alteram papel, situação e e-mail de um perfil;
--   * sempre deve existir ao menos um administrador ativo.
-- Chamadas sem auth.uid() (service role, migrations) passam pela 1ª regra,
-- mas nunca pela 2ª.
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not private.has_role('admin') then
    if new.role is distinct from old.role
       or new.active is distinct from old.active
       or new.email is distinct from old.email then
      raise exception 'Somente administradores podem alterar papel, situação ou e-mail de usuários.'
        using errcode = '42501';
    end if;
  end if;

  if old.role = 'admin' and old.active
     and (new.role <> 'admin' or not new.active)
     and not exists (
       select 1 from public.profiles p
       where p.id <> old.id and p.role = 'admin' and p.active
     ) then
    raise exception 'O sistema precisa de pelo menos um administrador ativo.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function private.guard_profile_update();

alter table public.profiles enable row level security;

create policy profiles_select_staff on public.profiles
  for select to authenticated
  using ((select private.is_staff()) or id = (select auth.uid()));

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select private.is_staff()))
  with check (id = (select auth.uid()));

create policy profiles_update_admin on public.profiles
  for update to authenticated
  using ((select private.has_role('admin')))
  with check ((select private.has_role('admin')));

-- Inserção só pelo trigger de auth.users; exclusão é desativação (active=false).

-- -----------------------------------------------------------------------------
-- Configurações da empresa (linha única)
-- -----------------------------------------------------------------------------

create table public.company_settings (
  id                     smallint primary key default 1 check (id = 1),
  legal_name             text check (legal_name is null or char_length(legal_name) <= 200),
  trade_name             text check (trade_name is null or char_length(trade_name) <= 120),
  -- CNPJ sem máscara. Aceita o formato alfanumérico (IN RFB 2.229/2024): 12 caracteres
  -- [0-9A-Z] + 2 dígitos verificadores numéricos.
  cnpj                   text check (cnpj is null or cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  state_registration     text,
  municipal_registration text,
  email                  text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone                  text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  whatsapp               text check (whatsapp is null or whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  website                text,
  address_zip            text check (address_zip is null or address_zip ~ '^[0-9]{8}$'),
  address_street         text,
  address_number         text,
  address_complement     text,
  address_district       text,
  address_city           text,
  address_state          char(2) check (address_state is null or address_state ~ '^[A-Z]{2}$'),
  logo_path              text,
  -- Dados bancários / Pix (usados em recibos e contratos)
  bank_name              text,
  bank_code              text check (bank_code is null or bank_code ~ '^[0-9]{3}$'),
  bank_agency            text,
  bank_account           text,
  bank_account_type      text check (bank_account_type is null or bank_account_type in ('corrente', 'poupanca', 'pagamento')),
  bank_holder_name       text,
  bank_holder_document   text check (bank_holder_document is null or bank_holder_document ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'),
  pix_key_type           text check (pix_key_type is null or pix_key_type in ('cpf', 'cnpj', 'email', 'telefone', 'aleatoria')),
  pix_key                text,
  -- Padrões de cobrança (aplicados quando o contrato prever encargos)
  late_fee_percent       numeric(5, 2) not null default 2.00 check (late_fee_percent between 0 and 100),
  monthly_interest_percent numeric(5, 2) not null default 1.00 check (monthly_interest_percent between 0 and 100),
  grace_days             smallint not null default 0 check (grace_days between 0 and 30),
  -- Foro / cidade de assinatura dos contratos
  contract_jurisdiction  text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  updated_by             uuid references public.profiles (id) on delete set null,
  constraint company_settings_pix_pair check ((pix_key_type is null) = (pix_key is null))
);

comment on table public.company_settings is 'Dados da Vetta usados automaticamente em contratos, recibos e documentos.';

create or replace function private.company_settings_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  return new;
end;
$$;

create trigger company_settings_stamp
  before update on public.company_settings
  for each row execute function private.company_settings_stamp();

insert into public.company_settings (id) values (1);

alter table public.company_settings enable row level security;

create policy company_settings_select_staff on public.company_settings
  for select to authenticated
  using ((select private.is_staff()));

create policy company_settings_update_admin on public.company_settings
  for update to authenticated
  using ((select private.has_role('admin')))
  with check ((select private.has_role('admin')));

-- -----------------------------------------------------------------------------
-- Auditoria
-- -----------------------------------------------------------------------------

create table public.audit_logs (
  id             uuid primary key default gen_random_uuid(),
  occurred_at    timestamptz not null default now(),
  actor_id       uuid,           -- sem FK: o registro sobrevive à remoção do usuário
  actor_email    text,
  action         text not null check (action ~ '^[A-Za-z_.]{3,64}$'),
  table_name     text,
  record_id      text,
  changed_fields text[],
  old_data       jsonb,
  new_data       jsonb,
  context        jsonb
);

comment on table public.audit_logs is
  'Trilha de auditoria imutável para a aplicação (sem UPDATE/DELETE por usuários). '
  'Retenção: ver docs/seguranca-lgpd.md.';

create index audit_logs_occurred_idx on public.audit_logs (occurred_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id, occurred_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, occurred_at desc);

-- Trigger genérico de auditoria de linhas. Uso:
--   create trigger x_audit after insert or update or delete on public.x
--     for each row execute function private.audit_row_change();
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
      return null;  -- nada relevante mudou
    end if;
  end if;

  v_id := coalesce(v_new ->> 'id', v_old ->> 'id');

  insert into public.audit_logs (actor_id, actor_email, action, table_name, record_id, changed_fields, old_data, new_data)
  values (
    (select auth.uid()),
    (select auth.jwt() ->> 'email'),
    tg_op,
    tg_table_name,
    v_id,
    v_changed,
    v_old,
    v_new
  );
  return null;
end;
$$;

-- Eventos de aplicação (ex.: envio de contrato, download de documento).
create or replace function public.log_event(
  p_action text,
  p_table_name text default null,
  p_record_id text default null,
  p_context jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.is_staff() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_action !~ '^[a-z_]+\.[a-z_.]+$' then
    raise exception 'Ação de auditoria inválida: %', p_action using errcode = '22023';
  end if;

  insert into public.audit_logs (actor_id, actor_email, action, table_name, record_id, context)
  values ((select auth.uid()), (select auth.jwt() ->> 'email'), p_action, p_table_name, p_record_id, p_context)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.log_event(text, text, text, jsonb) from public, anon;
grant execute on function public.log_event(text, text, text, jsonb) to authenticated;

alter table public.audit_logs enable row level security;

create policy audit_logs_select_admin on public.audit_logs
  for select to authenticated
  using ((select private.has_role('admin')));

revoke insert, update, delete, truncate on public.audit_logs from authenticated, anon;

create trigger profiles_audit
  after insert or update or delete on public.profiles
  for each row execute function private.audit_row_change();

create trigger company_settings_audit
  after update on public.company_settings
  for each row execute function private.audit_row_change();

-- -----------------------------------------------------------------------------
-- Notificações (por usuário)
-- -----------------------------------------------------------------------------

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  kind         text not null check (kind ~ '^[a-z_.]{3,64}$'),
  title        text not null check (char_length(title) <= 200),
  body         text,
  link         text check (link is null or link ~ '^/'),
  entity_table text,
  entity_id    uuid,
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);

create index notifications_user_unread_idx on public.notifications (user_id, created_at desc) where read_at is null;

alter table public.notifications enable row level security;

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- O usuário só pode marcar como lida; criação é feita por funções do sistema.
revoke insert, update, delete, truncate on public.notifications from authenticated, anon;
grant update (read_at) on public.notifications to authenticated;

-- -----------------------------------------------------------------------------
-- Privilégios: anon não acessa nenhuma tabela do schema public.
-- -----------------------------------------------------------------------------

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;

-- -----------------------------------------------------------------------------
-- Storage
-- -----------------------------------------------------------------------------
-- Buckets privados: acesso apenas via URL assinada temporária gerada para
-- usuários internos ativos. `branding` é público (logotipo, sem dados pessoais).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('drivers', 'drivers', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']),
  ('vehicles', 'vehicles', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']),
  ('contracts', 'contracts', false, 20971520,
    array['application/pdf']),
  ('inspections', 'inspections', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']),
  ('financial-documents', 'financial-documents', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']),
  ('branding', 'branding', true, 2097152,
    array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

create policy storage_private_select on storage.objects
  for select to authenticated
  using (
    bucket_id in ('drivers', 'vehicles', 'contracts', 'inspections', 'financial-documents')
    and (select private.is_staff())
  );

create policy storage_private_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('drivers', 'vehicles', 'contracts', 'inspections', 'financial-documents')
    and (select private.is_staff())
  );

-- Contratos (originais e assinados) nunca são sobrescritos nem removidos por usuários.
create policy storage_private_update on storage.objects
  for update to authenticated
  using (
    bucket_id in ('drivers', 'vehicles', 'inspections', 'financial-documents')
    and (select private.has_role('admin', 'gerente'))
  );

create policy storage_private_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('drivers', 'vehicles', 'inspections', 'financial-documents')
    and (select private.has_role('admin', 'gerente'))
  );

create policy storage_branding_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'branding' and (select private.has_role('admin')));

create policy storage_branding_update on storage.objects
  for update to authenticated
  using (bucket_id = 'branding' and (select private.has_role('admin')));

create policy storage_branding_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'branding' and (select private.has_role('admin')));
