-- =============================================================================
-- Fase 7 — Vistorias de entrega e devolução
-- Registro feito pelo celular: data/hora, km, combustível, condição geral, checklist,
-- acessórios, observações e fotos guiadas (bucket privado `inspections`).
-- Vinculada à locação, ao motorista, ao veículo e ao contrato. Depois de concluída é
-- imutável (inclusive as fotos); só pode ser cancelada por admin/gerente, com motivo.
-- Escrita apenas pelas RPCs inspection_* (security definer).
-- =============================================================================

create type public.inspection_kind as enum ('entrega', 'devolucao');
create type public.inspection_status as enum ('rascunho', 'concluida', 'cancelada');
create type public.inspection_condition as enum ('otimo', 'bom', 'regular', 'ruim');
create type public.inspection_photo_kind as enum (
  'frente', 'traseira', 'lateral_esquerda', 'lateral_direita', 'interior', 'painel', 'pneus', 'para_brisa', 'avaria'
);

-- Listas fechadas (espelhadas em src/modules/inspections/config.ts; teste unitário confere).
create or replace function private.inspection_checklist_items()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['lataria', 'pintura', 'vidros', 'farois', 'pneus', 'retrovisores', 'bancos', 'painel', 'ar_condicionado', 'limpeza']
$$;

create or replace function private.inspection_accessory_items()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['estepe', 'macaco', 'chave_roda', 'triangulo', 'documento', 'chave_reserva', 'tapetes', 'carregador', 'suporte_celular', 'manual']
$$;

create or replace function private.inspection_required_photos()
returns public.inspection_photo_kind[]
language sql
immutable
set search_path = ''
as $$
  select array['frente', 'traseira', 'lateral_esquerda', 'lateral_direita', 'interior', 'painel', 'pneus', 'para_brisa']::public.inspection_photo_kind[]
$$;

-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------
create table public.inspections (
  id                uuid primary key default gen_random_uuid(),
  number            bigint generated always as identity (start with 1) unique,
  kind              public.inspection_kind not null,
  status            public.inspection_status not null default 'rascunho',
  rental_id         uuid not null references public.rentals (id) on delete restrict,
  vehicle_id        uuid not null references public.vehicles (id) on delete restrict,
  driver_id         uuid not null references public.drivers (id) on delete restrict,
  contract_id       uuid references public.contracts (id) on delete restrict,
  performed_at      timestamptz not null default now(),
  odometer_km       integer check (odometer_km is null or odometer_km between 0 and 3000000),
  fuel_level        smallint check (fuel_level is null or fuel_level between 0 and 8),
  general_condition public.inspection_condition,
  checklist         jsonb not null default '{}'::jsonb check (jsonb_typeof(checklist) = 'object'),
  accessories       text[] not null default '{}' check (cardinality(accessories) <= 30),
  notes             text check (notes is null or char_length(notes) <= 4000),
  finished_at       timestamptz,
  finished_by       uuid references public.profiles (id) on delete set null,
  cancel_reason     text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  canceled_at       timestamptz,
  canceled_by       uuid references public.profiles (id) on delete set null,
  created_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint inspections_finished_check check (status <> 'concluida' or (finished_at is not null and odometer_km is not null
                                                and fuel_level is not null and general_condition is not null)),
  constraint inspections_canceled_check check (status <> 'cancelada' or (canceled_at is not null and cancel_reason is not null))
);

comment on table public.inspections is 'Vistorias de entrega e devolução (uma ativa por locação, veículo e tipo). Imutável depois de concluída.';
comment on column public.inspections.fuel_level is 'Nível de combustível em oitavos do tanque (0 = reserva, 8 = cheio).';
comment on column public.inspections.checklist is 'Itens de private.inspection_checklist_items(): {"lataria": {"status": "ok"|"avaria", "note": "..."}}.';

create unique index inspections_active_key on public.inspections (rental_id, vehicle_id, kind) where status <> 'cancelada';
create index inspections_rental_idx on public.inspections (rental_id, created_at desc);
create index inspections_vehicle_idx on public.inspections (vehicle_id, performed_at desc);
create index inspections_driver_idx on public.inspections (driver_id, performed_at desc);
create index inspections_status_idx on public.inspections (status, performed_at desc);

create table public.inspection_photos (
  id            uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections (id) on delete restrict,
  kind          public.inspection_photo_kind not null,
  caption       text check (caption is null or char_length(caption) <= 200),
  storage_path  text not null unique,
  thumb_path    text,
  mime_type     text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes    integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  sha256        text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  constraint inspection_photos_path_check check (storage_path like inspection_id::text || '/' || kind::text || '/%'),
  constraint inspection_photos_thumb_check check (thumb_path is null or thumb_path like inspection_id::text || '/' || kind::text || '/%')
);

comment on table public.inspection_photos is 'Fotos da vistoria no bucket privado `inspections`, caminho {vistoria}/{tipo}/{uuid}.jpg.';
create index inspection_photos_parent_idx on public.inspection_photos (inspection_id, kind, created_at);

create trigger inspections_set_updated_at before update on public.inspections
  for each row execute function private.set_updated_at();
create trigger inspections_audit after insert or update on public.inspections
  for each row execute function private.audit_row_change();
create trigger inspection_photos_audit after insert or delete on public.inspection_photos
  for each row execute function private.audit_row_change();

-- Fotos só entram ou saem enquanto a vistoria é rascunho.
create or replace function private.guard_inspection_photo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.inspection_status;
  v_parent uuid := case when tg_op = 'DELETE' then old.inspection_id else new.inspection_id end;
begin
  select status into v_status from public.inspections where id = v_parent;
  if v_status is distinct from 'rascunho' then
    raise exception 'Vistoria concluída ou cancelada não pode ter fotos alteradas.' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger inspection_photos_guard before insert or delete on public.inspection_photos
  for each row execute function private.guard_inspection_photo();

-- -----------------------------------------------------------------------------
-- RLS: equipe ativa consulta; vistoria só pelas RPCs; fotos inseridas/removidas pela
-- equipe enquanto a vistoria é rascunho (trigger acima).
-- -----------------------------------------------------------------------------
alter table public.inspections enable row level security;
alter table public.inspection_photos enable row level security;

create policy inspections_select_staff on public.inspections
  for select to authenticated using ((select private.is_staff()));
create policy inspection_photos_select_staff on public.inspection_photos
  for select to authenticated using ((select private.is_staff()));
create policy inspection_photos_insert_staff on public.inspection_photos
  for insert to authenticated with check ((select private.is_staff()));
create policy inspection_photos_delete_staff on public.inspection_photos
  for delete to authenticated using ((select private.is_staff()));

revoke all on public.inspections, public.inspection_photos from anon;
revoke insert, update, delete, truncate on public.inspections from authenticated;
revoke update, truncate on public.inspection_photos from authenticated;

-- -----------------------------------------------------------------------------
-- Validação e RPCs
-- -----------------------------------------------------------------------------
create or replace function private.lock_inspection(p_id uuid)
returns public.inspections
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.inspections;
begin
  if not private.is_staff() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  select * into i from public.inspections where id = p_id for update;
  if not found then
    raise exception 'Vistoria não encontrada.' using errcode = 'P0002';
  end if;
  return i;
end;
$$;

create or replace function private.inspection_label(i public.inspections)
returns text
language sql
stable
set search_path = ''
as $$
  select format('Vistoria de %s VIS-%s', case i.kind when 'entrega' then 'entrega' else 'devolução' end, lpad(i.number::text, 6, '0'))
$$;

/** Cria a vistoria (rascunho) de entrega ou devolução da locação, para o veículo atual dela. */
create or replace function public.inspection_create(p_rental uuid, p_kind public.inspection_kind)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_rental);
  v_odometer integer;
  v_contract uuid;
  v_id uuid;
begin
  if p_kind = 'entrega' and r.status not in ('pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado', 'ativa', 'suspensa') then
    raise exception 'A vistoria de entrega é feita antes da ativação ou com a locação em andamento.' using errcode = 'P0001';
  end if;
  if p_kind = 'devolucao' and r.status not in ('ativa', 'suspensa', 'encerrada') then
    raise exception 'A vistoria de devolução é feita com a locação ativa, suspensa ou recém-encerrada.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.inspections
              where rental_id = r.id and vehicle_id = r.vehicle_id and kind = p_kind and status <> 'cancelada') then
    raise exception 'Já existe uma vistoria de % para esta locação e veículo.',
      case p_kind when 'entrega' then 'entrega' else 'devolução' end using errcode = '23505';
  end if;

  -- Entrega: parte da quilometragem atual do veículo (conferida na vistoria).
  if p_kind = 'entrega' then
    select odometer_km into v_odometer from public.vehicles where id = r.vehicle_id;
  end if;
  select id into v_contract from public.contracts where rental_id = r.id;

  insert into public.inspections (kind, rental_id, vehicle_id, driver_id, contract_id, odometer_km)
  values (p_kind, r.id, r.vehicle_id, r.driver_id, v_contract, v_odometer)
  returning id into v_id;
  return v_id;
end;
$$;

/** Grava os dados de uma vistoria em rascunho (validação das listas fechadas). */
create or replace function public.inspection_save(
  p_id uuid,
  p_performed_at timestamptz,
  p_odometer integer,
  p_fuel smallint,
  p_condition public.inspection_condition,
  p_checklist jsonb,
  p_accessories text[],
  p_notes text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.inspections := private.lock_inspection(p_id);
  v_key text;
  v_item jsonb;
begin
  if i.status <> 'rascunho' then
    raise exception 'Vistoria concluída ou cancelada não pode ser alterada.' using errcode = 'P0001';
  end if;
  if p_performed_at is null or p_performed_at > now() + interval '10 minutes' or p_performed_at < timestamptz '2020-01-01' then
    raise exception 'Data e hora da vistoria inválidas.' using errcode = '22023';
  end if;
  if p_checklist is null or jsonb_typeof(p_checklist) <> 'object' then
    raise exception 'Checklist inválido.' using errcode = '22023';
  end if;
  for v_key, v_item in select * from jsonb_each(p_checklist) loop
    if not v_key = any (private.inspection_checklist_items()) then
      raise exception 'Item de checklist desconhecido: %.', v_key using errcode = '22023';
    end if;
    if jsonb_typeof(v_item) <> 'object' or coalesce(v_item ->> 'status', '') not in ('ok', 'avaria')
       or char_length(coalesce(v_item ->> 'note', '')) > 300
       or exists (select 1 from jsonb_object_keys(v_item) k where k not in ('status', 'note')) then
      raise exception 'Situação inválida no item %.', v_key using errcode = '22023';
    end if;
  end loop;
  if exists (select 1 from unnest(coalesce(p_accessories, '{}')) a where not a = any (private.inspection_accessory_items())) then
    raise exception 'Acessório desconhecido.' using errcode = '22023';
  end if;

  update public.inspections set
    performed_at = p_performed_at,
    odometer_km = p_odometer,
    fuel_level = p_fuel,
    general_condition = p_condition,
    checklist = p_checklist,
    accessories = (select coalesce(array_agg(distinct a order by a), '{}') from unnest(coalesce(p_accessories, '{}')) a),
    notes = nullif(btrim(coalesce(p_notes, '')), ''),
    updated_by = auth.uid()
  where id = i.id;
end;
$$;

/** Conclui a vistoria: confere os dados obrigatórios e as fotos; depois disso, nada muda. */
create or replace function public.inspection_finish(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.inspections := private.lock_inspection(p_id);
  v_missing text[];
  v_photos text[];
  v_delivery integer;
  v_contract uuid;
begin
  if i.status <> 'rascunho' then
    raise exception 'Esta vistoria já foi concluída ou cancelada.' using errcode = 'P0001';
  end if;
  if i.odometer_km is null or i.fuel_level is null or i.general_condition is null then
    raise exception 'Informe quilometragem, nível de combustível e condição geral.' using errcode = '23514';
  end if;
  select array_agg(item) into v_missing
    from unnest(private.inspection_checklist_items()) item
   where not i.checklist ? item;
  if v_missing is not null then
    raise exception 'Checklist incompleto: %.', array_to_string(v_missing, ', ') using errcode = '23514';
  end if;

  select array_agg(distinct kind::text) into v_photos from public.inspection_photos where inspection_id = i.id;
  select array_agg(k::text) into v_missing
    from unnest(private.inspection_required_photos()) k
   where not k::text = any (coalesce(v_photos, '{}'));
  if v_missing is not null then
    raise exception 'Faltam fotos: %.', array_to_string(v_missing, ', ') using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_each(i.checklist) e where e.value ->> 'status' = 'avaria')
     and not 'avaria' = any (coalesce(v_photos, '{}')) then
    raise exception 'Há itens com avaria: fotografe os detalhes das avarias.' using errcode = '23514';
  end if;

  if i.kind = 'devolucao' then
    select odometer_km into v_delivery from public.inspections
     where rental_id = i.rental_id and vehicle_id = i.vehicle_id and kind = 'entrega' and status = 'concluida';
    if v_delivery is not null and i.odometer_km < v_delivery then
      raise exception 'A quilometragem da devolução (%) é menor que a da entrega (%).', i.odometer_km, v_delivery using errcode = '23514';
    end if;
  end if;

  select id into v_contract from public.contracts where rental_id = i.rental_id;
  update public.inspections set
    status = 'concluida', finished_at = now(), finished_by = auth.uid(), updated_by = auth.uid(),
    contract_id = coalesce(v_contract, contract_id)
  where id = i.id;

  insert into public.rental_events (rental_id, kind, description, data)
  values (i.rental_id, 'vistoria', private.inspection_label(i) || ' concluída',
          jsonb_build_object('inspection_id', i.id, 'kind', i.kind, 'odometer_km', i.odometer_km, 'fuel_level', i.fuel_level));
end;
$$;

/** Cancela: rascunho por qualquer membro da equipe; concluída só por admin/gerente. */
create or replace function public.inspection_cancel(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.inspections := private.lock_inspection(p_id);
  v_reason text := private.required_reason(p_reason);
begin
  if i.status = 'cancelada' then
    raise exception 'Esta vistoria já está cancelada.' using errcode = 'P0001';
  end if;
  if i.status = 'concluida' and not private.has_role('admin', 'gerente') then
    raise exception 'Somente administradores e gerentes cancelam vistorias concluídas.' using errcode = '42501';
  end if;
  update public.inspections set
    status = 'cancelada', cancel_reason = v_reason, canceled_at = now(), canceled_by = auth.uid(), updated_by = auth.uid()
  where id = i.id;
  if i.status = 'concluida' then
    insert into public.rental_events (rental_id, kind, description, data)
    values (i.rental_id, 'vistoria', private.inspection_label(i) || ' cancelada: ' || v_reason,
            jsonb_build_object('inspection_id', i.id, 'kind', i.kind));
  end if;
end;
$$;

revoke all on function
  private.inspection_checklist_items(),
  private.inspection_accessory_items(),
  private.inspection_required_photos(),
  private.guard_inspection_photo(),
  private.lock_inspection(uuid),
  private.inspection_label(public.inspections)
from public, anon, authenticated;

revoke all on function
  public.inspection_create(uuid, public.inspection_kind),
  public.inspection_save(uuid, timestamptz, integer, smallint, public.inspection_condition, jsonb, text[], text),
  public.inspection_finish(uuid),
  public.inspection_cancel(uuid, text)
from public, anon;

grant execute on function
  public.inspection_create(uuid, public.inspection_kind),
  public.inspection_save(uuid, timestamptz, integer, smallint, public.inspection_condition, jsonb, text[], text),
  public.inspection_finish(uuid),
  public.inspection_cancel(uuid, text)
to authenticated;
