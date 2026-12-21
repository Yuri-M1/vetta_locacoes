-- =============================================================================
-- Vetta Locações — Fase 2: cadastros
-- Motoristas, documentos, veículos, fotos/documentos dos veículos,
-- categorias de manutenção e histórico por registro.
-- =============================================================================

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- Funções de normalização e validação (defesa em profundidade: o banco valida
-- mesmo que a aplicação falhe)
-- -----------------------------------------------------------------------------

-- Texto para busca: minúsculo e sem acentos ("João" -> "joao").
create or replace function private.normalize_search(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(value, '')))
$$;

create or replace function private.is_valid_cpf(value text)
returns boolean
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  d int[];
  s int;
  r int;
begin
  if value is null or value !~ '^\d{11}$' or value ~ '^(\d)\1{10}$' then
    return false;
  end if;
  d := array(select substr(value, i, 1)::int from generate_series(1, 11) as i);
  s := 0;
  for i in 1..9 loop s := s + d[i] * (11 - i); end loop;
  r := (s * 10) % 11;
  if r = 10 then r := 0; end if;
  if r <> d[10] then return false; end if;
  s := 0;
  for i in 1..10 loop s := s + d[i] * (12 - i); end loop;
  r := (s * 10) % 11;
  if r = 10 then r := 0; end if;
  return r = d[11];
end;
$$;

-- Renavam: 11 dígitos; DV = (soma(10 primeiros × 3,2,9,8,7,6,5,4,3,2) × 10) mod 11, 10 → 0.
create or replace function private.is_valid_renavam(value text)
returns boolean
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  w int[] := array[3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  s int := 0;
  r int;
begin
  if value is null or value !~ '^\d{11}$' or value ~ '^(\d)\1{10}$' then
    return false;
  end if;
  for i in 1..10 loop s := s + substr(value, i, 1)::int * w[i]; end loop;
  r := (s * 10) % 11;
  if r = 10 then r := 0; end if;
  return r = substr(value, 11, 1)::int;
end;
$$;

grant execute on function private.normalize_search(text) to authenticated, service_role;
grant execute on function private.is_valid_cpf(text) to authenticated, service_role;
grant execute on function private.is_valid_renavam(text) to authenticated, service_role;

-- Preenche created_by / updated_by e protege a exclusão lógica.
create or replace function private.stamp_and_guard_soft_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
    new.updated_by := new.created_by;
    if new.deleted_at is not null then
      raise exception 'Registro não pode ser criado já excluído.' using errcode = '22023';
    end if;
    return new;
  end if;

  new.updated_at := now();
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  new.created_by := old.created_by;
  new.created_at := old.created_at;

  if new.deleted_at is distinct from old.deleted_at then
    if (select auth.uid()) is not null and not private.has_role('admin', 'gerente') then
      raise exception 'Somente administradores e gerentes podem excluir ou restaurar registros.'
        using errcode = '42501';
    end if;
    new.deleted_by := case when new.deleted_at is null then null else (select auth.uid()) end;
  elsif old.deleted_at is not null then
    raise exception 'Registro excluído não pode ser alterado.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------

create type public.driver_status as enum ('em_analise', 'ativo', 'inativo', 'bloqueado');
create type public.marital_status as enum ('solteiro', 'casado', 'uniao_estavel', 'divorciado', 'separado', 'viuvo');
create type public.driver_document_kind as enum ('foto_perfil', 'cnh_frente', 'cnh_verso', 'identidade', 'comprovante_residencia', 'outro');
create type public.vehicle_status as enum ('disponivel', 'locado', 'em_manutencao', 'indisponivel', 'vendido');
create type public.fuel_type as enum ('flex', 'gasolina', 'etanol', 'diesel', 'gnv', 'eletrico', 'hibrido');
create type public.acquisition_type as enum ('a_vista', 'financiado', 'consorcio', 'leasing', 'outro');
create type public.vehicle_photo_kind as enum ('frontal', 'traseira', 'lateral_esquerda', 'lateral_direita', 'interna', 'painel', 'adicional');
create type public.vehicle_document_kind as enum ('crlv', 'apolice_seguro', 'ipva', 'nota_fiscal', 'outro');
create type public.maintenance_kind as enum ('preventiva', 'corretiva');

-- -----------------------------------------------------------------------------
-- Motoristas
-- -----------------------------------------------------------------------------

create table public.drivers (
  id                 uuid primary key default gen_random_uuid(),
  full_name          text not null check (char_length(btrim(full_name)) between 3 and 150),
  cpf                text not null check (private.is_valid_cpf(cpf)),
  rg                 text check (rg is null or char_length(rg) <= 20),
  rg_issuer          text check (rg_issuer is null or char_length(rg_issuer) <= 20),
  birth_date         date not null,
  marital_status     public.marital_status,
  email              text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  mobile_phone       text not null check (mobile_phone ~ '^\+[1-9][0-9]{7,14}$'),
  whatsapp           text check (whatsapp is null or whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  address_zip        text check (address_zip is null or address_zip ~ '^[0-9]{8}$'),
  address_street     text,
  address_number     text,
  address_complement text,
  address_district   text,
  address_city       text,
  address_state      char(2) check (address_state is null or address_state ~ '^[A-Z]{2}$'),
  cnh_number         text not null check (cnh_number ~ '^\d{11}$' and cnh_number !~ '^(\d)\1{10}$'),
  cnh_category       text not null check (cnh_category in ('A', 'B', 'AB', 'C', 'AC', 'D', 'AD', 'E', 'AE')),
  cnh_expiry_date    date not null,
  cnh_ear            boolean not null default false,
  apps               text[] not null default '{}' check (apps <@ array['uber', '99', 'indrive', 'outros']),
  experience_years   smallint check (experience_years is null or experience_years between 0 and 60),
  status             public.driver_status not null default 'em_analise',
  status_reason      text check (status_reason is null or char_length(status_reason) <= 500),
  notes              text check (notes is null or char_length(notes) <= 2000),
  search_name        text generated always as (private.normalize_search(full_name)) stored,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references public.profiles (id) on delete set null,
  updated_by         uuid references public.profiles (id) on delete set null,
  deleted_at         timestamptz,
  deleted_by         uuid references public.profiles (id) on delete set null
);

comment on table public.drivers is 'Motoristas (locatários). Dados pessoais protegidos pela LGPD — acesso apenas da equipe ativa.';
comment on column public.drivers.cnh_ear is 'CNH com observação EAR (Exerce Atividade Remunerada), exigida pelos aplicativos.';

create unique index drivers_cpf_key on public.drivers (cpf) where deleted_at is null;
create unique index drivers_cnh_key on public.drivers (cnh_number) where deleted_at is null;
create index drivers_status_idx on public.drivers (status) where deleted_at is null;
create index drivers_cnh_expiry_idx on public.drivers (cnh_expiry_date) where deleted_at is null;
create index drivers_search_trgm_idx on public.drivers using gin (search_name extensions.gin_trgm_ops);

-- Regras de negócio que dependem da data de hoje (não cabem em CHECK).
create or replace function private.validate_driver()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.birth_date is distinct from old.birth_date then
    if new.birth_date > (private.today_br() - interval '18 years')::date then
      raise exception 'O motorista precisa ter pelo menos 18 anos.' using errcode = '23514';
    end if;
    if new.birth_date < date '1900-01-01' then
      raise exception 'Data de nascimento inválida.' using errcode = '23514';
    end if;
  end if;
  if new.status = 'bloqueado' and nullif(btrim(coalesce(new.status_reason, '')), '') is null then
    raise exception 'Informe o motivo do bloqueio.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger drivers_validate
  before insert or update on public.drivers
  for each row execute function private.validate_driver();

create trigger drivers_stamp
  before insert or update on public.drivers
  for each row execute function private.stamp_and_guard_soft_delete();

create trigger drivers_audit
  after insert or update or delete on public.drivers
  for each row execute function private.audit_row_change();

alter table public.drivers enable row level security;

create policy drivers_select_staff on public.drivers
  for select to authenticated using ((select private.is_staff()));
create policy drivers_insert_staff on public.drivers
  for insert to authenticated with check ((select private.is_staff()));
create policy drivers_update_staff on public.drivers
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
-- Sem DELETE: exclusão é lógica (deleted_at), restrita a admin/gerente pelo trigger.

-- Documentos e fotos do motorista ------------------------------------------------

create table public.driver_documents (
  id           uuid primary key default gen_random_uuid(),
  driver_id    uuid not null references public.drivers (id) on delete restrict,
  kind         public.driver_document_kind not null,
  storage_path text not null unique,
  thumb_path   text,
  file_name    text check (file_name is null or char_length(file_name) <= 255),
  mime_type    text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes   integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  sha256       text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  constraint driver_documents_path_check check (storage_path like driver_id::text || '/%'),
  constraint driver_documents_thumb_check check (thumb_path is null or thumb_path like driver_id::text || '/%')
);

comment on table public.driver_documents is 'Arquivos no bucket privado `drivers`, caminho {driver_id}/{tipo}/{uuid}.ext. O mais recente de cada tipo é o vigente.';

create index driver_documents_driver_idx on public.driver_documents (driver_id, kind, created_at desc);

create trigger driver_documents_audit
  after insert or delete on public.driver_documents
  for each row execute function private.audit_row_change();

alter table public.driver_documents enable row level security;

create policy driver_documents_select_staff on public.driver_documents
  for select to authenticated using ((select private.is_staff()));
create policy driver_documents_insert_staff on public.driver_documents
  for insert to authenticated with check ((select private.is_staff()));
create policy driver_documents_delete_manager on public.driver_documents
  for delete to authenticated using ((select private.has_role('admin', 'gerente')));

-- -----------------------------------------------------------------------------
-- Veículos
-- -----------------------------------------------------------------------------

create table public.vehicles (
  id                      uuid primary key default gen_random_uuid(),
  brand                   text not null check (char_length(btrim(brand)) between 2 and 60),
  model                   text not null check (char_length(btrim(model)) between 1 and 80),
  version                 text check (version is null or char_length(version) <= 120),
  manufacture_year        smallint not null check (manufacture_year between 1980 and 2100),
  model_year              smallint not null,
  color                   text not null check (char_length(btrim(color)) between 2 and 40),
  -- Placa sem hífen: antiga (AAA9999) ou Mercosul (AAA9A99)
  plate                   text not null check (plate ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),
  renavam                 text check (renavam is null or private.is_valid_renavam(renavam)),
  chassis                 text check (chassis is null or chassis ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  fuel                    public.fuel_type not null default 'flex',
  engine                  text check (engine is null or char_length(engine) <= 40),
  odometer_km             integer not null default 0 check (odometer_km between 0 and 3000000),
  licensing_due_date      date,
  ipva_due_date           date,
  has_insurance           boolean not null default false,
  insurer                 text,
  insurance_policy_number text,
  insurance_due_date      date,
  acquisition_date        date,
  acquisition_value       numeric(14, 2) check (acquisition_value is null or acquisition_value >= 0),
  acquisition_type        public.acquisition_type,
  acquisition_notes       text check (acquisition_notes is null or char_length(acquisition_notes) <= 2000),
  status                  public.vehicle_status not null default 'disponivel',
  notes                   text check (notes is null or char_length(notes) <= 2000),
  search_text             text generated always as (
                            private.normalize_search(brand || ' ' || model || ' ' || coalesce(version, '') || ' ' || plate)
                          ) stored,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  created_by              uuid references public.profiles (id) on delete set null,
  updated_by              uuid references public.profiles (id) on delete set null,
  deleted_at              timestamptz,
  deleted_by              uuid references public.profiles (id) on delete set null,
  constraint vehicles_model_year_check check (model_year between manufacture_year and manufacture_year + 1),
  constraint vehicles_insurance_check check (
    not has_insurance or (insurer is not null and insurance_due_date is not null)
  )
);

comment on column public.vehicles.status is
  '"locado" só é definido/removido pelas operações de locação (Fase 3), nunca manualmente.';

create unique index vehicles_plate_key on public.vehicles (plate) where deleted_at is null;
create unique index vehicles_renavam_key on public.vehicles (renavam) where deleted_at is null and renavam is not null;
create unique index vehicles_chassis_key on public.vehicles (chassis) where deleted_at is null and chassis is not null;
create index vehicles_status_idx on public.vehicles (status) where deleted_at is null;
create index vehicles_search_trgm_idx on public.vehicles using gin (search_text extensions.gin_trgm_ops);

-- O status "locado" pertence ao módulo de locações. As funções de locação
-- (Fase 3) liberam a troca definindo `set local vetta.rental_operation = 'on'`.
create or replace function private.guard_vehicle_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_rental_op boolean := coalesce(current_setting('vetta.rental_operation', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    if new.status = 'locado' and not v_rental_op then
      raise exception 'Um veículo não pode ser cadastrado como locado. Crie uma locação.' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.status is distinct from old.status
     and (new.status = 'locado' or old.status = 'locado')
     and not v_rental_op then
    raise exception 'O status "locado" é controlado pelas locações. Encerre ou crie uma locação.' using errcode = 'P0001';
  end if;

  if new.deleted_at is not null and old.deleted_at is null and old.status = 'locado' then
    raise exception 'Veículo locado não pode ser excluído.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger vehicles_guard_status
  before insert or update on public.vehicles
  for each row execute function private.guard_vehicle_status();

create trigger vehicles_stamp
  before insert or update on public.vehicles
  for each row execute function private.stamp_and_guard_soft_delete();

create trigger vehicles_audit
  after insert or update or delete on public.vehicles
  for each row execute function private.audit_row_change();

alter table public.vehicles enable row level security;

create policy vehicles_select_staff on public.vehicles
  for select to authenticated using ((select private.is_staff()));
create policy vehicles_insert_staff on public.vehicles
  for insert to authenticated with check ((select private.is_staff()));
create policy vehicles_update_staff on public.vehicles
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- Fotos do veículo --------------------------------------------------------------

create table public.vehicle_photos (
  id           uuid primary key default gen_random_uuid(),
  vehicle_id   uuid not null references public.vehicles (id) on delete restrict,
  kind         public.vehicle_photo_kind not null,
  caption      text check (caption is null or char_length(caption) <= 200),
  storage_path text not null unique,
  thumb_path   text,
  mime_type    text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes   integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  sha256       text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  constraint vehicle_photos_path_check check (storage_path like vehicle_id::text || '/photos/%'),
  constraint vehicle_photos_thumb_check check (thumb_path is null or thumb_path like vehicle_id::text || '/photos/%')
);

create index vehicle_photos_vehicle_idx on public.vehicle_photos (vehicle_id, kind, created_at desc);

create trigger vehicle_photos_audit
  after insert or delete on public.vehicle_photos
  for each row execute function private.audit_row_change();

alter table public.vehicle_photos enable row level security;

create policy vehicle_photos_select_staff on public.vehicle_photos
  for select to authenticated using ((select private.is_staff()));
create policy vehicle_photos_insert_staff on public.vehicle_photos
  for insert to authenticated with check ((select private.is_staff()));
create policy vehicle_photos_delete_manager on public.vehicle_photos
  for delete to authenticated using ((select private.has_role('admin', 'gerente')));

-- Documentos do veículo (CRLV, apólice, IPVA, nota fiscal) -----------------------

create table public.vehicle_documents (
  id           uuid primary key default gen_random_uuid(),
  vehicle_id   uuid not null references public.vehicles (id) on delete restrict,
  kind         public.vehicle_document_kind not null,
  storage_path text not null unique,
  thumb_path   text,
  file_name    text check (file_name is null or char_length(file_name) <= 255),
  mime_type    text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes   integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  sha256       text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  constraint vehicle_documents_path_check check (storage_path like vehicle_id::text || '/docs/%'),
  constraint vehicle_documents_thumb_check check (thumb_path is null or thumb_path like vehicle_id::text || '/docs/%')
);

create index vehicle_documents_vehicle_idx on public.vehicle_documents (vehicle_id, kind, created_at desc);

create trigger vehicle_documents_audit
  after insert or delete on public.vehicle_documents
  for each row execute function private.audit_row_change();

alter table public.vehicle_documents enable row level security;

create policy vehicle_documents_select_staff on public.vehicle_documents
  for select to authenticated using ((select private.is_staff()));
create policy vehicle_documents_insert_staff on public.vehicle_documents
  for insert to authenticated with check ((select private.is_staff()));
create policy vehicle_documents_delete_manager on public.vehicle_documents
  for delete to authenticated using ((select private.has_role('admin', 'gerente')));

-- -----------------------------------------------------------------------------
-- Categorias de despesas de manutenção
-- -----------------------------------------------------------------------------

create table public.maintenance_categories (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (char_length(btrim(name)) between 2 and 80),
  description     text check (description is null or char_length(description) <= 500),
  kind            public.maintenance_kind not null,
  -- Intervalos para alertas de manutenção preventiva (Fase 4); nulos = sem alerta
  interval_km     integer check (interval_km is null or interval_km between 500 and 200000),
  interval_months smallint check (interval_months is null or interval_months between 1 and 60),
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create unique index maintenance_categories_name_key on public.maintenance_categories (private.normalize_search(name));

create trigger maintenance_categories_set_updated_at
  before update on public.maintenance_categories
  for each row execute function private.set_updated_at();

create trigger maintenance_categories_audit
  after insert or update on public.maintenance_categories
  for each row execute function private.audit_row_change();

alter table public.maintenance_categories enable row level security;

create policy maintenance_categories_select_staff on public.maintenance_categories
  for select to authenticated using ((select private.is_staff()));
create policy maintenance_categories_insert_manager on public.maintenance_categories
  for insert to authenticated with check ((select private.has_role('admin', 'gerente')));
create policy maintenance_categories_update_manager on public.maintenance_categories
  for update to authenticated
  using ((select private.has_role('admin', 'gerente')))
  with check ((select private.has_role('admin', 'gerente')));
-- Sem DELETE: categorias são desativadas para preservar o histórico de despesas.

-- Dados iniciais (dados de referência do sistema, não de demonstração)
insert into public.maintenance_categories (name, description, kind, interval_km, interval_months) values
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
  ('Outros', 'Despesas não classificadas.', 'corretiva', null, null);

-- -----------------------------------------------------------------------------
-- Configuração: antecedência dos alertas de vencimento
-- -----------------------------------------------------------------------------

alter table public.company_settings
  add column expiry_alert_days smallint not null default 30 check (expiry_alert_days between 1 and 120);

comment on column public.company_settings.expiry_alert_days is
  'Dias de antecedência para alertas de CNH, licenciamento, IPVA e seguro.';

-- -----------------------------------------------------------------------------
-- Histórico por registro (para a equipe; sem expor valores dos campos)
-- -----------------------------------------------------------------------------

create index audit_logs_parent_idx on public.audit_logs (
  table_name,
  (coalesce(new_data ->> 'driver_id', old_data ->> 'driver_id', new_data ->> 'vehicle_id', old_data ->> 'vehicle_id'))
);

create or replace function public.record_history(p_entity text, p_id uuid)
returns table (
  occurred_at    timestamptz,
  action         text,
  table_name     text,
  changed_fields text[],
  actor_name     text,
  details        jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_staff() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_entity not in ('drivers', 'vehicles') then
    raise exception 'Entidade inválida.' using errcode = '22023';
  end if;

  return query
  select
    a.occurred_at,
    a.action,
    a.table_name,
    a.changed_fields,
    coalesce(p.full_name, a.actor_email, 'Sistema'),
    case
      when a.table_name in ('driver_documents', 'vehicle_photos', 'vehicle_documents')
        then jsonb_build_object('kind', coalesce(a.new_data ->> 'kind', a.old_data ->> 'kind'))
      when a.action = 'UPDATE' and 'status' = any (a.changed_fields)
        then jsonb_build_object('from', a.old_data ->> 'status', 'to', a.new_data ->> 'status')
      else null
    end
  from public.audit_logs a
  left join public.profiles p on p.id = a.actor_id
  where (a.table_name = p_entity and a.record_id = p_id::text)
     or (
       a.table_name = any (case when p_entity = 'drivers'
                                then array['driver_documents']
                                else array['vehicle_photos', 'vehicle_documents'] end)
       and coalesce(a.new_data ->> 'driver_id', a.old_data ->> 'driver_id', a.new_data ->> 'vehicle_id', a.old_data ->> 'vehicle_id') = p_id::text
     )
  order by a.occurred_at desc
  limit 200;
end;
$$;

revoke all on function public.record_history(text, uuid) from public, anon;
grant execute on function public.record_history(text, uuid) to authenticated;
