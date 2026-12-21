-- =============================================================================
-- Fase 5 — Contratos (parte 2)
-- Modelos versionados, contrato por locação, versões geradas, documentos
-- (original e assinado) com SHA-256 e registro de envios pelo WhatsApp.
-- Fluxo de assinatura: o motorista assina no portal gov.br (assinador.iti.br) e
-- devolve o PDF; a equipe faz o upload. Enviar não é assinar.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Locação: situação "contrato assinado" passa a ocupar veículo e motorista
-- -----------------------------------------------------------------------------
create or replace function private.rental_is_open(s public.rental_status)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$ select s in ('pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado', 'ativa', 'suspensa') $$;

create or replace function private.rental_is_pre_active(s public.rental_status)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$ select s in ('pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado') $$;

drop index public.rentals_vehicle_open_key;
drop index public.rentals_driver_open_key;
create unique index rentals_vehicle_open_key on public.rentals (vehicle_id)
  where status in ('pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado', 'ativa', 'suspensa');
create unique index rentals_driver_open_key on public.rentals (driver_id)
  where status in ('pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'contrato_assinado', 'ativa', 'suspensa')
    and not allow_concurrent;

-- Empresa: exigir contrato assinado antes de entregar o veículo.
alter table public.company_settings
  add column require_signed_contract boolean not null default false;
comment on column public.company_settings.require_signed_contract is
  'Quando ligado, a locação só pode ser ativada com contrato assinado registrado.';

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.contract_status as enum (
  'gerado',               -- Documento gerado
  'enviado_whatsapp',     -- Enviado pelo WhatsApp (aguardando assinatura)
  'aguardando_assinatura',-- Entregue por outro meio, aguardando assinatura
  'assinado',             -- PDF assinado recebido e registrado
  'cancelado',
  'substituido'           -- Substituído por nova versão
);
create type public.contract_document_kind as enum ('original', 'assinado');
create type public.contract_delivery_channel as enum ('whatsapp', 'manual');

-- -----------------------------------------------------------------------------
-- Modelos de contrato (versões). Publicado = imutável.
-- -----------------------------------------------------------------------------
create table public.contract_templates (
  id             uuid primary key default gen_random_uuid(),
  version        integer not null unique,
  name           text not null check (char_length(btrim(name)) between 3 and 120),
  clauses        jsonb not null,
  notes          text check (notes is null or char_length(notes) <= 2000),
  legal_reviewed boolean not null default false,
  is_current     boolean not null default false,
  published_at   timestamptz,
  published_by   uuid references public.profiles (id) on delete set null,
  created_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint contract_templates_current_check check (not is_current or published_at is not null)
);
comment on table public.contract_templates is
  'Versões do modelo contratual. Cláusulas: [{title, text}] com campos {{grupo.campo}}. Publicadas não mudam.';
create unique index contract_templates_current_key on public.contract_templates (is_current) where is_current;

create or replace function private.guard_contract_template()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  c jsonb;
begin
  if tg_op = 'INSERT' then
    new.version := coalesce((select max(version) from public.contract_templates), 0) + 1;
    new.published_at := null;
    new.published_by := null;
    new.is_current := false;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.version := old.version;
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

  if jsonb_typeof(new.clauses) <> 'array' or jsonb_array_length(new.clauses) not between 1 and 60 then
    raise exception 'O modelo precisa ter de 1 a 60 cláusulas.' using errcode = '23514';
  end if;
  for c in select value from jsonb_array_elements(new.clauses) loop
    if jsonb_typeof(c) <> 'object' or jsonb_typeof(c -> 'title') <> 'string' or jsonb_typeof(c -> 'text') <> 'string'
       or char_length(btrim(c ->> 'title')) not between 2 and 150 or char_length(btrim(c ->> 'text')) not between 2 and 10000 then
      raise exception 'Cada cláusula precisa de título (até 150 caracteres) e texto (até 10.000).' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

create trigger contract_templates_guard before insert or update on public.contract_templates
  for each row execute function private.guard_contract_template();
create trigger contract_templates_set_updated_at before update on public.contract_templates
  for each row execute function private.set_updated_at();
create trigger contract_templates_audit after insert or update or delete on public.contract_templates
  for each row execute function private.audit_row_change();

-- -----------------------------------------------------------------------------
-- Contratos (um por locação), versões geradas e documentos
-- -----------------------------------------------------------------------------
create table public.contracts (
  id                 uuid primary key default gen_random_uuid(),
  number             integer not null unique,
  rental_id          uuid not null unique references public.rentals (id) on delete restrict,
  driver_id          uuid not null references public.drivers (id) on delete restrict,
  vehicle_id         uuid not null references public.vehicles (id) on delete restrict,
  current_version_id uuid,
  status             public.contract_status not null default 'gerado',
  created_by         uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
comment on table public.contracts is 'Contrato da locação. A situação espelha a versão atual.';
comment on column public.contracts.number is 'Mesmo número da locação (CTR-000012 ↔ LOC-000012): um contrato por locação.';
comment on column public.contracts.status is 'Espelho da situação da versão atual (para listas e filtros).';
create index contracts_driver_idx on public.contracts (driver_id);
create index contracts_status_idx on public.contracts (status);

create table public.contract_versions (
  id                     uuid primary key,
  contract_id            uuid not null references public.contracts (id) on delete restrict,
  version                integer not null check (version > 0),
  template_id            uuid not null references public.contract_templates (id) on delete restrict,
  status                 public.contract_status not null default 'gerado',
  data                   jsonb not null check (jsonb_typeof(data) = 'object'),
  generated_at           timestamptz not null default now(),
  generated_by           uuid references public.profiles (id) on delete set null default auth.uid(),
  sent_at                timestamptz,
  sent_by                uuid references public.profiles (id) on delete set null,
  sent_channel           public.contract_delivery_channel,
  sent_to                text check (sent_to is null or char_length(sent_to) <= 120),
  signed_on              date,
  signed_at              timestamptz,
  signed_registered_by   uuid references public.profiles (id) on delete set null,
  signature_detected     boolean,
  canceled_at            timestamptz,
  canceled_by            uuid references public.profiles (id) on delete set null,
  cancel_reason          text check (cancel_reason is null or char_length(cancel_reason) <= 500),
  superseded_at          timestamptz,
  superseded_by          uuid references public.contract_versions (id) on delete restrict,
  updated_at             timestamptz not null default now(),
  unique (contract_id, version),
  constraint contract_versions_signed_check check (status <> 'assinado' or (signed_on is not null and signed_at is not null)),
  constraint contract_versions_cancel_check check (status <> 'cancelado' or cancel_reason is not null)
);
comment on table public.contract_versions is
  'Cada geração do contrato. `data` guarda os valores usados no PDF (fotografia do cadastro na emissão).';
create index contract_versions_contract_idx on public.contract_versions (contract_id, version desc);

alter table public.contracts
  add constraint contracts_current_version_fkey foreign key (current_version_id)
  references public.contract_versions (id) on delete restrict;

create table public.contract_documents (
  id           uuid primary key default gen_random_uuid(),
  version_id   uuid not null references public.contract_versions (id) on delete restrict,
  kind         public.contract_document_kind not null,
  storage_path text not null unique,
  sha256       text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes   integer not null check (size_bytes > 0 and size_bytes <= 20971520),
  file_name    text check (file_name is null or char_length(file_name) <= 255),
  uploaded_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  unique (version_id, kind)
);
comment on table public.contract_documents is
  'Arquivos do contrato no bucket `contracts`: original gerado e PDF assinado, com SHA-256 para conferência de integridade.';

create table public.whatsapp_messages (
  id                  uuid primary key default gen_random_uuid(),
  contract_version_id uuid references public.contract_versions (id) on delete restrict,
  provider            text not null check (char_length(provider) <= 40),
  to_phone            text not null check (char_length(to_phone) <= 30),
  status              text not null check (status in ('enviado', 'falhou')),
  provider_message_id text check (provider_message_id is null or char_length(provider_message_id) <= 200),
  error               text check (error is null or char_length(error) <= 1000),
  created_by          uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at          timestamptz not null default now()
);
comment on table public.whatsapp_messages is 'Registro de cada tentativa de envio pelo provedor de WhatsApp (sucesso ou falha).';
create index whatsapp_messages_version_idx on public.whatsapp_messages (contract_version_id, created_at desc);

create trigger contracts_set_updated_at before update on public.contracts
  for each row execute function private.set_updated_at();
create trigger contract_versions_set_updated_at before update on public.contract_versions
  for each row execute function private.set_updated_at();
create trigger contracts_audit after insert or update on public.contracts
  for each row execute function private.audit_row_change();
create trigger contract_versions_audit after insert or update on public.contract_versions
  for each row execute function private.audit_row_change();
create trigger contract_documents_audit after insert on public.contract_documents
  for each row execute function private.audit_row_change();
create trigger whatsapp_messages_audit after insert on public.whatsapp_messages
  for each row execute function private.audit_row_change();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.contract_templates enable row level security;
alter table public.contracts enable row level security;
alter table public.contract_versions enable row level security;
alter table public.contract_documents enable row level security;
alter table public.whatsapp_messages enable row level security;

create policy contract_templates_select_staff on public.contract_templates
  for select to authenticated using ((select private.is_staff()));
create policy contract_templates_insert_admin on public.contract_templates
  for insert to authenticated with check ((select private.has_role('admin')));
create policy contract_templates_update_admin on public.contract_templates
  for update to authenticated using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy contract_templates_delete_draft on public.contract_templates
  for delete to authenticated using ((select private.has_role('admin')) and published_at is null);

create policy contracts_select_staff on public.contracts
  for select to authenticated using ((select private.is_staff()));
create policy contract_versions_select_staff on public.contract_versions
  for select to authenticated using ((select private.is_staff()));
create policy contract_documents_select_staff on public.contract_documents
  for select to authenticated using ((select private.is_staff()));
create policy whatsapp_messages_select_staff on public.whatsapp_messages
  for select to authenticated using ((select private.is_staff()));

revoke all on public.contract_templates, public.contracts, public.contract_versions, public.contract_documents,
  public.whatsapp_messages from anon;
revoke insert, update, delete, truncate on public.contracts, public.contract_versions, public.contract_documents,
  public.whatsapp_messages from authenticated;
revoke truncate on public.contract_templates from authenticated;

-- -----------------------------------------------------------------------------
-- Funções auxiliares
-- -----------------------------------------------------------------------------
create or replace function private.contract_number(p_number bigint)
returns text
language sql
immutable
set search_path = ''
as $$ select 'CTR-' || lpad(p_number::text, 6, '0') $$;

-- Versão atual do contrato, travada para atualização.
create or replace function private.lock_contract_version(p_version uuid)
returns public.contract_versions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contract_versions;
begin
  if not private.is_staff() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  select * into v from public.contract_versions where id = p_version for update;
  if not found then
    raise exception 'Versão do contrato não encontrada.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.contracts where id = v.contract_id and current_version_id = v.id) then
    raise exception 'Esta não é a versão atual do contrato.' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- Atualiza a versão, o espelho em contracts e (antes da ativação) a situação da locação.
create or replace function private.contract_set_status(p_version uuid, p_status public.contract_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.contracts;
  r public.rentals;
  v_rental_status public.rental_status;
begin
  update public.contract_versions set status = p_status where id = p_version;
  update public.contracts set status = p_status where current_version_id = p_version returning * into c;
  if c.id is null then
    return;
  end if;
  select * into r from public.rentals where id = c.rental_id;
  if not private.rental_is_pre_active(r.status) then
    return;
  end if;
  v_rental_status := case p_status
    when 'gerado' then 'aguardando_contrato'
    when 'enviado_whatsapp' then 'aguardando_assinatura'
    when 'aguardando_assinatura' then 'aguardando_assinatura'
    when 'assinado' then 'contrato_assinado'
    else 'pre_cadastro'
  end;
  if v_rental_status is distinct from r.status then
    perform private.rental_op_on();
    update public.rentals set status = v_rental_status where id = r.id;
    perform private.rental_op_off();
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPCs do contrato
-- -----------------------------------------------------------------------------

-- Registra uma versão gerada. O servidor da aplicação monta o PDF, envia ao Storage
-- em {locação}/{versão}/original.pdf e informa o SHA-256 calculado.
create or replace function public.contract_register_generated(
  p_rental uuid, p_version_id uuid, p_version integer, p_template uuid, p_data jsonb, p_path text, p_sha256 text, p_size integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_rental);
  t public.contract_templates;
  c public.contracts;
  cur public.contract_versions;
  v_next integer;
begin
  if r.status in ('encerrada', 'cancelada') then
    raise exception 'Locação encerrada ou cancelada não recebe novo contrato.' using errcode = 'P0001';
  end if;
  select * into t from public.contract_templates where id = p_template;
  if not found or t.published_at is null then
    raise exception 'Modelo de contrato não publicado.' using errcode = 'P0001';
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
    insert into public.contracts (number, rental_id, driver_id, vehicle_id) values (r.number, r.id, r.driver_id, r.vehicle_id)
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
  -- O número da versão está impresso no PDF: precisa ser o próximo (outra geração simultânea muda isso).
  if p_version is distinct from v_next then
    raise exception 'Outra versão do contrato foi gerada ao mesmo tempo. Atualize a página e tente novamente.' using errcode = '40001';
  end if;
  insert into public.contract_versions (id, contract_id, version, template_id, data)
  values (p_version_id, c.id, v_next, t.id, p_data);
  insert into public.contract_documents (version_id, kind, storage_path, sha256, size_bytes, file_name)
  values (p_version_id, 'original', p_path, p_sha256, p_size,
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
$$;

-- Envio ao motorista: pelo WhatsApp (após resposta de sucesso do provedor) ou registro manual.
create or replace function public.contract_register_delivery(
  p_version uuid, p_channel public.contract_delivery_channel, p_to text, p_provider text default null, p_message_id text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contract_versions := private.lock_contract_version(p_version);
  c public.contracts;
begin
  if v.status not in ('gerado', 'enviado_whatsapp', 'aguardando_assinatura') then
    raise exception 'Só um contrato ainda não assinado pode ser enviado.' using errcode = 'P0001';
  end if;
  if p_channel is null or nullif(btrim(p_to), '') is null then
    raise exception 'Informe o canal e o destinatário do envio.' using errcode = '22023';
  end if;
  if p_channel = 'whatsapp' and (nullif(btrim(p_provider), '') is null or nullif(btrim(p_message_id), '') is null) then
    raise exception 'Envio pelo WhatsApp exige a confirmação do provedor.' using errcode = '22023';
  end if;
  select * into c from public.contracts where id = v.contract_id;

  update public.contract_versions
     set sent_at = now(), sent_by = auth.uid(), sent_channel = p_channel, sent_to = left(btrim(p_to), 120)
   where id = v.id;
  if p_channel = 'whatsapp' then
    insert into public.whatsapp_messages (contract_version_id, provider, to_phone, status, provider_message_id)
    values (v.id, left(p_provider, 40), left(btrim(p_to), 30), 'enviado', left(p_message_id, 200));
  end if;
  perform private.contract_set_status(v.id,
    case when p_channel = 'whatsapp' then 'enviado_whatsapp' else 'aguardando_assinatura' end::public.contract_status);
  perform private.log_rental_event(c.rental_id, 'contrato',
    case when p_channel = 'whatsapp'
      then format('Contrato %s v%s enviado pelo WhatsApp para %s. Aguardando assinatura.', private.contract_number(c.number), v.version, btrim(p_to))
      else format('Entrega do contrato %s v%s registrada manualmente (%s). Aguardando assinatura.', private.contract_number(c.number), v.version, btrim(p_to))
    end,
    jsonb_build_object('version_id', v.id, 'channel', p_channel, 'message_id', p_message_id));
end;
$$;

-- Falha do provedor: fica registrada, sem mudar a situação do contrato.
create or replace function public.contract_log_whatsapp_failure(p_version uuid, p_to text, p_provider text, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_staff() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.contract_versions where id = p_version) then
    raise exception 'Versão do contrato não encontrada.' using errcode = 'P0002';
  end if;
  insert into public.whatsapp_messages (contract_version_id, provider, to_phone, status, error)
  values (p_version, left(coalesce(p_provider, '—'), 40), left(coalesce(btrim(p_to), '—'), 30), 'falhou', left(coalesce(p_error, 'Erro desconhecido'), 1000));
end;
$$;

-- PDF assinado devolvido pelo motorista. A equipe confirma que conferiu a assinatura
-- no validador oficial (validar.iti.gov.br); o sistema guarda o arquivo e o SHA-256.
create or replace function public.contract_register_signed(
  p_version uuid, p_path text, p_sha256 text, p_size integer, p_file_name text,
  p_signed_on date, p_signature_detected boolean, p_confirmed boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contract_versions := private.lock_contract_version(p_version);
  c public.contracts;
  v_original text;
begin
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

  insert into public.contract_documents (version_id, kind, storage_path, sha256, size_bytes, file_name)
  values (v.id, 'assinado', p_path, p_sha256, p_size, left(nullif(btrim(p_file_name), ''), 255));
  update public.contract_versions
     set signed_on = p_signed_on, signed_at = now(), signed_registered_by = auth.uid(), signature_detected = p_signature_detected
   where id = v.id;
  perform private.contract_set_status(v.id, 'assinado');
  perform private.log_rental_event(c.rental_id, 'contrato',
    format('Contrato %s v%s assinado em %s; PDF assinado registrado (SHA-256 %s…).',
      private.contract_number(c.number), v.version, to_char(p_signed_on, 'DD/MM/YYYY'), left(p_sha256, 12)),
    jsonb_build_object('version_id', v.id, 'sha256', p_sha256, 'signature_detected', p_signature_detected));
end;
$$;

-- Cancelamento (admin/gerente; contrato assinado de locação em andamento: só admin).
create or replace function public.contract_cancel(p_version uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.contract_versions := private.lock_contract_version(p_version);
  c public.contracts;
  r public.rentals;
begin
  if not private.has_role('admin', 'gerente') then
    raise exception 'Somente administrador ou gerente cancela contratos.' using errcode = '42501';
  end if;
  if v.status in ('cancelado', 'substituido') then
    raise exception 'Este contrato já está cancelado ou substituído.' using errcode = 'P0001';
  end if;
  perform private.required_reason(p_reason, 'o motivo do cancelamento');
  select * into c from public.contracts where id = v.contract_id;
  select * into r from public.rentals where id = c.rental_id;
  if v.status = 'assinado' and r.status in ('ativa', 'suspensa') and not private.has_role('admin') then
    raise exception 'Contrato assinado de locação em andamento só pode ser cancelado pelo administrador.' using errcode = '42501';
  end if;
  update public.contract_versions
     set canceled_at = now(), canceled_by = auth.uid(), cancel_reason = left(btrim(p_reason), 500)
   where id = v.id;
  perform private.contract_set_status(v.id, 'cancelado');
  perform private.log_rental_event(c.rental_id, 'contrato',
    format('Contrato %s v%s cancelado: %s', private.contract_number(c.number), v.version, left(btrim(p_reason), 500)),
    jsonb_build_object('version_id', v.id));
end;
$$;

-- Publicação de um modelo (admin): vira o modelo atual; o anterior fica no histórico.
create or replace function public.contract_template_publish(p_id uuid, p_legal_reviewed boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.contract_templates;
begin
  if not private.has_role('admin') then
    raise exception 'Somente o administrador publica modelos de contrato.' using errcode = '42501';
  end if;
  select * into t from public.contract_templates where id = p_id for update;
  if not found then
    raise exception 'Modelo não encontrado.' using errcode = 'P0002';
  end if;
  if t.published_at is not null then
    raise exception 'Este modelo já foi publicado.' using errcode = 'P0001';
  end if;
  perform set_config('vetta.template_publish', 'on', true);
  update public.contract_templates set is_current = false where is_current;
  update public.contract_templates
     set published_at = now(), published_by = auth.uid(), is_current = true, legal_reviewed = coalesce(p_legal_reviewed, false)
   where id = t.id;
  perform set_config('vetta.template_publish', 'off', true);
  perform public.log_event('contract_template.published', 'contract_templates', t.id::text,
    jsonb_build_object('version', t.version, 'legal_reviewed', coalesce(p_legal_reviewed, false)));
end;
$$;

-- Nova versão (rascunho) a partir de um modelo existente.
create or replace function public.contract_template_new_draft(p_from uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.contract_templates;
  v_id uuid;
begin
  if not private.has_role('admin') then
    raise exception 'Somente o administrador edita modelos de contrato.' using errcode = '42501';
  end if;
  if exists (select 1 from public.contract_templates where published_at is null) then
    raise exception 'Já existe um rascunho de modelo. Publique ou exclua o rascunho antes de criar outro.' using errcode = 'P0001';
  end if;
  select * into t from public.contract_templates where id = p_from;
  if not found then
    raise exception 'Modelo não encontrado.' using errcode = 'P0002';
  end if;
  insert into public.contract_templates (name, clauses, notes) values (t.name, t.clauses, t.notes) returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Integração com a locação
-- -----------------------------------------------------------------------------

-- Locação com contrato assinado: condições não mudam sem cancelar o contrato.
create or replace function private.guard_rental_signed_contract()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('vetta.rental_operation', true), '') = 'on' or not private.rental_is_pre_active(old.status) then
    return new;
  end if;
  if (new.driver_id, new.vehicle_id, new.start_date, new.expected_end_date, new.billing_period, new.rent_amount,
      new.fee_amount, new.fee_description, new.discount_amount, new.first_due_date, new.deposit_amount, new.payment_method,
      new.km_limit, new.excess_km_fee, new.late_fine_percent, new.late_interest_percent, new.maintenance_policy,
      new.fuel_policy, new.insurance_terms)
     is distinct from
     (old.driver_id, old.vehicle_id, old.start_date, old.expected_end_date, old.billing_period, old.rent_amount,
      old.fee_amount, old.fee_description, old.discount_amount, old.first_due_date, old.deposit_amount, old.payment_method,
      old.km_limit, old.excess_km_fee, old.late_fine_percent, old.late_interest_percent, old.maintenance_policy,
      old.fuel_policy, old.insurance_terms)
     and exists (select 1 from public.contracts where rental_id = old.id and status = 'assinado') then
    raise exception 'O contrato desta locação já foi assinado. Para alterar as condições, cancele o contrato e gere um novo.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger rentals_guard_signed_contract before update on public.rentals
  for each row execute function private.guard_rental_signed_contract();

-- Locação cancelada: o contrato vigente (não substituído) é cancelado junto.
create or replace function private.cancel_contract_with_rental()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.contracts;
begin
  if new.status = 'cancelada' and old.status <> 'cancelada' then
    select * into c from public.contracts where rental_id = new.id;
    if c.current_version_id is not null and c.status not in ('cancelado', 'substituido') then
      update public.contract_versions
         set canceled_at = now(), canceled_by = auth.uid(), cancel_reason = 'Locação cancelada.', status = 'cancelado'
       where id = c.current_version_id;
      update public.contracts set status = 'cancelado' where id = c.id;
    end if;
  end if;
  return null;
end;
$$;

create trigger rentals_cancel_contract after update of status on public.rentals
  for each row execute function private.cancel_contract_with_rental();

-- Ativação: aceita locações com contrato assinado e respeita a exigência da empresa.
create or replace function public.rental_activate(p_id uuid, p_odometer_start integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_id);
  d public.drivers;
  v public.vehicles;
  v_count integer;
begin
  if not private.rental_is_pre_active(r.status) then
    raise exception 'Só é possível ativar uma locação ainda não iniciada.' using errcode = 'P0001';
  end if;
  if coalesce((select require_signed_contract from public.company_settings where id = 1), false)
     and not exists (select 1 from public.contracts where rental_id = r.id and status = 'assinado') then
    raise exception 'A empresa exige contrato assinado antes da entrega do veículo. Registre o PDF assinado na aba Contrato.'
      using errcode = 'P0001';
  end if;
  select * into d from public.drivers where id = r.driver_id;
  if d.status <> 'ativo' then
    raise exception 'O motorista precisa estar com cadastro ativo (situação atual: %).', d.status using errcode = 'P0001';
  end if;
  if d.cnh_expiry_date < private.today_br() then
    raise exception 'A CNH do motorista está vencida desde %.', to_char(d.cnh_expiry_date, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  select * into v from public.vehicles where id = r.vehicle_id for update;
  if v.status <> 'disponivel' then
    raise exception 'O veículo não está disponível (situação atual: %).', v.status using errcode = 'P0001';
  end if;
  if p_odometer_start is null or p_odometer_start < v.odometer_km then
    raise exception 'A quilometragem de entrega não pode ser menor que a cadastrada (% km).', v.odometer_km using errcode = '22023';
  end if;

  perform private.rental_op_on();
  update public.rentals set status = 'ativa', status_reason = null, billing_anchor_date = first_due_date where id = r.id;
  insert into public.rental_vehicles (rental_id, vehicle_id, start_date, odometer_start)
  values (r.id, r.vehicle_id, r.start_date, p_odometer_start);
  perform private.set_vehicle_status(r.vehicle_id, 'locado', p_odometer_start);
  v_count := private.generate_rent_receivables(r.id, r.start_date, r.first_due_date, r.start_date);
  perform private.log_rental_event(r.id, 'ativada',
    format('Locação ativada. %s parcela(s) gerada(s). Km de entrega: %s.', v_count, private.fmt_int(p_odometer_start)),
    jsonb_build_object('odometer_start', p_odometer_start, 'installments', v_count));
  perform private.rental_op_off();
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilégios das funções
-- -----------------------------------------------------------------------------
revoke all on function
  private.rental_is_pre_active(public.rental_status),
  private.contract_number(bigint),
  private.lock_contract_version(uuid),
  private.contract_set_status(uuid, public.contract_status),
  private.guard_contract_template(),
  private.guard_rental_signed_contract(),
  private.cancel_contract_with_rental()
from public, anon;
grant execute on function private.rental_is_pre_active(public.rental_status) to authenticated, service_role;
grant execute on function private.contract_number(bigint) to authenticated, service_role;

revoke all on function
  public.contract_register_generated(uuid, uuid, integer, uuid, jsonb, text, text, integer),
  public.contract_register_delivery(uuid, public.contract_delivery_channel, text, text, text),
  public.contract_log_whatsapp_failure(uuid, text, text, text),
  public.contract_register_signed(uuid, text, text, integer, text, date, boolean, boolean),
  public.contract_cancel(uuid, text),
  public.contract_template_publish(uuid, boolean),
  public.contract_template_new_draft(uuid)
from public, anon;
grant execute on function
  public.contract_register_generated(uuid, uuid, integer, uuid, jsonb, text, text, integer),
  public.contract_register_delivery(uuid, public.contract_delivery_channel, text, text, text),
  public.contract_log_whatsapp_failure(uuid, text, text, text),
  public.contract_register_signed(uuid, text, text, integer, text, date, boolean, boolean),
  public.contract_cancel(uuid, text),
  public.contract_template_publish(uuid, boolean),
  public.contract_template_new_draft(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- Modelo inicial (v1): minuta para revisão jurídica, publicada como atual.
-- -----------------------------------------------------------------------------
insert into public.contract_templates (name, clauses, notes)
values (
  'Contrato de locação de veículo para motorista de aplicativo',
  $tpl$[{"title":"Das partes","text":"LOCADORA: {{locador.razao_social}}, inscrita no CNPJ sob o nº {{locador.cnpj}}, com sede em {{locador.endereco}}, contato {{locador.contato}}, doravante denominada LOCADORA.\n\nLOCATÁRIO: {{locatario.nome}}, {{locatario.estado_civil}}, inscrito no CPF sob o nº {{locatario.cpf}}, {{locatario.rg}}, portador da CNH {{locatario.cnh}}, residente em {{locatario.endereco}}, telefone {{locatario.telefone}}, e-mail {{locatario.email}}, doravante denominado LOCATÁRIO.\n\nAs partes celebram o presente contrato de locação de veículo, que se rege pelas cláusulas abaixo e, no que for omisso, pelos arts. 565 a 578 do Código Civil."},{"title":"Do objeto","text":"Constitui objeto deste contrato a locação, pela LOCADORA ao LOCATÁRIO, do veículo descrito na cláusula seguinte, mediante o pagamento do aluguel e demais valores aqui previstos, nos termos do art. 565 do Código Civil. Este contrato está vinculado à locação {{locacao.numero}}."},{"title":"Do veículo","text":"O veículo locado é: {{veiculo.descricao}}, ano {{veiculo.ano}}, cor {{veiculo.cor}}, combustível {{veiculo.combustivel}}, placa {{veiculo.placa}}, RENAVAM {{veiculo.renavam}}, chassi {{veiculo.chassi}}. O estado de conservação, a quilometragem, o nível de combustível e os acessórios serão registrados na vistoria de entrega, que integra este contrato."},{"title":"Da finalidade de uso","text":"O veículo destina-se exclusivamente ao uso pelo LOCATÁRIO na atividade de transporte remunerado privado individual de passageiros por meio de aplicativos e ao seu uso pessoal, sendo vedada a utilização para fins diversos, como transporte de cargas, competições, aprendizagem de direção ou qualquer atividade ilícita. O uso em desacordo com a finalidade autoriza a rescisão do contrato, sem prejuízo das perdas e danos (art. 570 do Código Civil)."},{"title":"Do prazo","text":"A locação vigorará de {{locacao.inicio}} a {{locacao.termino}}, pelo prazo de {{locacao.prazo}}, podendo ser renovada por acordo entre as partes, mediante registro no sistema da LOCADORA."},{"title":"Do valor do aluguel","text":"Pela locação, o LOCATÁRIO pagará o aluguel de {{locacao.aluguel}} por período {{locacao.periodicidade}}. Taxas adicionais: {{locacao.taxas}}. Desconto concedido: {{locacao.desconto}}. Valor total por período: {{locacao.valor_periodo}}. O pagamento será feito por {{locacao.forma_pagamento}}{{locador.dados_pagamento}}."},{"title":"Da periodicidade e dos vencimentos","text":"O aluguel é devido com periodicidade {{locacao.periodicidade}}, com vencimento {{locacao.vencimento}}, sendo o primeiro vencimento em {{locacao.primeiro_vencimento}}. Períodos incompletos no início ou no término da locação serão cobrados de forma proporcional aos dias de uso."},{"title":"Da caução","text":"Caução: {{locacao.caucao}}. A caução constitui garantia do cumprimento das obrigações do LOCATÁRIO, não se confunde com o aluguel e será devolvida ao final da locação, após a vistoria de devolução, deduzidos os valores comprovadamente devidos pelo LOCATÁRIO (aluguéis em atraso, danos, multas de trânsito, franquia de seguro e demais encargos previstos neste contrato), com demonstração dos descontos."},{"title":"Das obrigações da locadora","text":"Nos termos do art. 566 do Código Civil, a LOCADORA obriga-se a: (a) entregar o veículo em condições de uso, com documentação regular; (b) manter o veículo em estado de servir ao uso a que se destina, realizando as manutenções que lhe cabem conforme este contrato; (c) garantir ao LOCATÁRIO o uso pacífico do veículo durante a vigência do contrato; (d) fornecer recibo dos valores pagos."},{"title":"Das obrigações do locatário","text":"Nos termos do art. 569 do Código Civil, o LOCATÁRIO obriga-se a: (a) servir-se do veículo para o uso convencionado e tratá-lo com o mesmo cuidado como se seu fosse; (b) pagar pontualmente o aluguel e os encargos; (c) comunicar imediatamente à LOCADORA qualquer dano, defeito, sinistro, apreensão ou turbação; (d) manter válida sua CNH e as condições exigidas pelas plataformas de transporte; (e) restituir o veículo, ao final da locação, no estado em que o recebeu, salvo as deteriorações naturais do uso regular; (f) não permitir que terceiros conduzam o veículo sem autorização expressa da LOCADORA."},{"title":"Da manutenção preventiva e corretiva","text":"A manutenção preventiva (revisões, troca de óleo, filtros e itens de desgaste programado) será realizada nos prazos e quilometragens indicados pela LOCADORA, que poderá convocar o LOCATÁRIO para apresentar o veículo. Reparos decorrentes de uso inadequado, negligência ou acidente causado pelo LOCATÁRIO serão de sua responsabilidade. Condições específicas: {{locacao.manutencao}}"},{"title":"Do seguro e da franquia","text":"Condições de seguro: {{locacao.seguro}}. Em caso de sinistro coberto, o valor da franquia e os prejuízos não cobertos pela apólice serão de responsabilidade do LOCATÁRIO quando este der causa ao evento ou descumprir as obrigações deste contrato."},{"title":"Das multas de trânsito","text":"As infrações de trânsito cometidas durante a vigência da locação são de responsabilidade do LOCATÁRIO, que deverá ser indicado como condutor infrator nos termos do art. 257 do Código de Trânsito Brasileiro, assinando os formulários necessários no prazo informado pela LOCADORA. Os valores das multas e eventuais encargos poderão ser cobrados do LOCATÁRIO ou deduzidos da caução."},{"title":"Dos acidentes e danos","text":"Em caso de acidente, o LOCATÁRIO deverá: (a) comunicar a LOCADORA imediatamente; (b) providenciar o boletim de ocorrência quando exigido; (c) não assumir responsabilidade ou firmar acordos sem anuência da LOCADORA. Os danos causados ao veículo ou a terceiros por culpa do LOCATÁRIO serão por ele indenizados, observada a cobertura de seguro existente."},{"title":"Do uso adequado do veículo","text":"É vedado ao LOCATÁRIO: conduzir sob efeito de álcool ou substâncias psicoativas; transportar passageiros acima da lotação; alterar características do veículo; remover ou danificar rastreador e equipamentos instalados; utilizar o veículo fora do território nacional sem autorização. O rastreador instalado no veículo é de conhecimento do LOCATÁRIO e destina-se à proteção do patrimônio da LOCADORA."},{"title":"Da quilometragem","text":"Franquia de quilometragem: {{locacao.franquia_km}}. Quilômetro excedente: {{locacao.km_excedente}}. A quilometragem será apurada pelas vistorias de entrega e devolução e pelo hodômetro do veículo."},{"title":"Do combustível","text":"O combustível é de responsabilidade do LOCATÁRIO. Condições: {{locacao.combustivel}}"},{"title":"Da proibição de sublocação","text":"É vedado ao LOCATÁRIO sublocar, ceder, emprestar ou transferir a terceiros, a qualquer título, o veículo ou os direitos deste contrato sem autorização prévia e por escrito da LOCADORA, sob pena de rescisão imediata."},{"title":"Do roubo ou furto","text":"Em caso de roubo ou furto, o LOCATÁRIO deverá comunicar imediatamente a LOCADORA e registrar o boletim de ocorrência, entregando cópia à LOCADORA no prazo de 24 (vinte e quatro) horas, além das chaves e documentos que estiverem em seu poder. A responsabilidade do LOCATÁRIO será apurada conforme a cobertura de seguro e a existência de culpa."},{"title":"Dos atrasos e da inadimplência","text":"O atraso no pagamento sujeitará o LOCATÁRIO a multa de {{locacao.multa_atraso}} e juros de mora de {{locacao.juros_mora}}, {{locacao.tolerancia}}. O atraso superior a 7 (sete) dias, ou a reincidência, autoriza a LOCADORA a suspender a locação, solicitar a devolução do veículo e rescindir o contrato, sem prejuízo da cobrança dos valores devidos."},{"title":"Da rescisão","text":"O contrato poderá ser rescindido: (a) por qualquer das partes, mediante aviso prévio de 7 (sete) dias, com acerto dos valores proporcionais; (b) pela LOCADORA, de imediato, em caso de descumprimento contratual pelo LOCATÁRIO, nos termos do art. 570 do Código Civil; (c) em caso de perda total, roubo ou furto do veículo. A rescisão antecipada observará o disposto no art. 571 do Código Civil."},{"title":"Da devolução do veículo","text":"Ao término ou rescisão do contrato, o LOCATÁRIO devolverá o veículo no local indicado pela LOCADORA, com documentos, chaves e acessórios. A não devolução no prazo, após notificação, sujeitará o LOCATÁRIO ao pagamento do aluguel arbitrado pela LOCADORA enquanto mantiver o veículo e à responsabilidade pelos danos, ainda que decorrentes de caso fortuito (art. 575 do Código Civil), sem prejuízo das medidas legais cabíveis."},{"title":"Das vistorias de entrega e devolução","text":"Na entrega e na devolução, as partes realizarão vistoria com registro fotográfico, quilometragem, nível de combustível, condições gerais e acessórios. Os relatórios de vistoria integram este contrato e servirão de base para apuração de danos e valores devidos."},{"title":"Do tratamento de dados pessoais","text":"A LOCADORA tratará os dados pessoais do LOCATÁRIO (dados cadastrais, documentos, CNH, endereço, telefone, fotografias e dados de localização do rastreador) para execução deste contrato, cumprimento de obrigações legais e regulatórias (inclusive de trânsito) e exercício regular de direitos, nos termos do art. 7º, incisos II, V e VI, da Lei nº 13.709/2018 (LGPD). Os dados serão armazenados com controle de acesso, compartilhados apenas quando necessário (órgãos de trânsito, seguradora, autoridades) e mantidos pelo prazo exigido em lei. O LOCATÁRIO poderá exercer os direitos previstos no art. 18 da LGPD pelos canais de contato da LOCADORA."},{"title":"Das disposições gerais e do foro","text":"Este contrato obriga as partes e seus sucessores. Tolerâncias não implicam novação. As comunicações poderão ser feitas pelos contatos informados neste instrumento, inclusive por aplicativo de mensagens. Fica eleito o foro da comarca de {{locador.foro}} para dirimir as questões oriundas deste contrato."},{"title":"Das assinaturas","text":"E, por estarem de acordo, as partes assinam este contrato eletronicamente, podendo o LOCATÁRIO utilizar a assinatura eletrônica do portal gov.br, ou fisicamente, na presença de duas testemunhas, em {{cidade_emissao}}."}]$tpl$::jsonb,
  'Minuta-modelo elaborada com base no Código Civil (arts. 565 a 578), no Código de Trânsito Brasileiro e na LGPD (Lei 13.709/2018). Não é parecer jurídico: submeta à revisão de advogado antes do uso comercial.'
);
select set_config('vetta.template_publish', 'on', true);
update public.contract_templates set published_at = now(), is_current = true where version = 1;
select set_config('vetta.template_publish', 'off', true);
