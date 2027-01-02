-- =============================================================================
-- Rodatrampo — cadastro do motorista interessado (01/01/2027)
--
-- O anúncio pago no Instagram leva o botão "Cadastre-se" para cadastromotorista.rodatrampo.com/{código}
-- (um código público por anúncio). O motorista preenche o formulário (mesmos campos do modelo da
-- Conexxa: dados pessoais, endereços, rotina de trabalho, contatos de referência e documentos) e
-- o cadastro chega à locadora dona do anúncio, que aprova ou reprova (com motivo). Os e-mails ao
-- motorista e aos administradores saem pela aplicação (Resend).
--
-- O formulário público não tem sessão: tudo passa por Server Actions com a service role, que
-- chamam as funções driver_signup_* / driver_lead_create / driver_lead_submit (só service_role).
-- Os arquivos vão direto do navegador ao bucket privado driver-leads por URL de envio assinada.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Código público do anúncio (link do botão "Cadastre-se")
-- -----------------------------------------------------------------------------
create or replace function private.random_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 10)
$$;
revoke all on function private.random_code() from public, anon;
grant execute on function private.random_code() to authenticated, service_role, rt_definer;

alter table public.vehicle_listings add column public_code text;
update public.vehicle_listings set public_code = private.random_code() where public_code is null;
alter table public.vehicle_listings
  alter column public_code set default private.random_code(),
  alter column public_code set not null,
  add constraint vehicle_listings_public_code_check check (public_code ~ '^[0-9a-z]{6,20}$');
create unique index vehicle_listings_public_code_key on public.vehicle_listings (public_code);
comment on column public.vehicle_listings.public_code is 'Código do link público de cadastro do motorista interessado (cadastromotorista.rodatrampo.com/{código}).';

-- O código não muda depois de criado (o link pode estar num anúncio pago no ar).
create or replace function private.vehicle_listings_keep_code()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.public_code := old.public_code;
  return new;
end;
$$;
revoke all on function private.vehicle_listings_keep_code() from public, anon;
create trigger vehicle_listings_keep_code before update of public_code on public.vehicle_listings
  for each row execute function private.vehicle_listings_keep_code();

-- vehicle_listing_ad passa a devolver o código.
create or replace function public.vehicle_listing_ad(p_vehicle uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'listing_id', l.id,
    'public_code', l.public_code,
    'vehicle_id', v.id,
    'brand', v.brand,
    'model', v.model,
    'version', v.version,
    'manufacture_year', v.manufacture_year,
    'model_year', v.model_year,
    'color', v.color,
    'vehicle_status', v.status,
    'vehicle_type', t.name,
    'base_kind', coalesce(t.base_kind, 'carro'),
    'weekly_price', l.weekly_price,
    'deposit_amount', l.deposit_amount,
    'deposit_installments', l.deposit_installments,
    'deposit_installment_amount', l.deposit_installment_amount,
    'maintenance_by', l.maintenance_by,
    'insurance_by', l.insurance_by,
    'notes', l.notes,
    'active', l.active,
    'company_name', coalesce(nullif(btrim(cs.trade_name), ''), nullif(btrim(cs.legal_name), ''), 'Locadora'),
    'company_whatsapp', coalesce(cs.whatsapp, cs.phone),
    'logo_path', cs.logo_path
  )
    from public.vehicles v
    left join public.vehicle_types t on t.id = v.vehicle_type_id
    left join public.vehicle_listings l on l.vehicle_id = v.id
    left join public.company_settings cs on cs.tenant_id = v.tenant_id
   where v.id = p_vehicle and v.deleted_at is null
$$;

-- -----------------------------------------------------------------------------
-- 2. Motoristas interessados
-- -----------------------------------------------------------------------------
create type public.driver_lead_status as enum ('enviando', 'em_analise', 'aprovado', 'reprovado');

create table public.driver_leads (
  id                      uuid primary key default gen_random_uuid(),
  tenant_id               uuid not null references public.tenants (id) on delete cascade,
  listing_id              uuid references public.vehicle_listings (id) on delete set null,
  vehicle_id              uuid references public.vehicles (id) on delete set null,
  vehicle_label           text not null check (char_length(vehicle_label) <= 200),
  status                  public.driver_lead_status not null default 'enviando',
  -- Etapa 1: dados pessoais
  full_name               text not null check (char_length(btrim(full_name)) between 5 and 150),
  rg                      text not null check (char_length(btrim(rg)) between 3 and 20),
  cpf                     text not null check (private.is_valid_cpf(cpf)),
  whatsapp                text not null check (whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  email                   text not null check (char_length(email) <= 200 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  instagram               text check (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  -- Etapa 2: endereços
  home_address            text not null check (char_length(btrim(home_address)) between 8 and 300),
  parking_same_as_home    boolean not null default false,
  parking_address         text not null check (char_length(btrim(parking_address)) between 8 and 300),
  -- Etapa 3: rotina de trabalho
  km_per_day              integer not null check (km_per_day between 1 and 2000),
  work_start              time not null,
  work_end                time not null,
  apps                    text[] not null check (cardinality(apps) > 0 and apps <@ array['uber', '99', 'indrive', 'particular', 'outro']),
  app_experience          text not null check (app_experience in ('0-1', '1-2', '2-4', '4+')),
  black_category          boolean not null,
  private_rides           boolean not null,
  has_garage              boolean not null,
  model_interest          text not null check (char_length(btrim(model_interest)) between 2 and 120),
  can_afford              boolean not null,
  other_occupation        boolean not null,
  other_occupation_detail text check (other_occupation_detail is null or char_length(other_occupation_detail) <= 200),
  ev_experience           boolean,
  -- Etapa 4: contatos de referência
  ref1_name               text not null check (char_length(btrim(ref1_name)) between 2 and 120),
  ref1_phone              text not null check (ref1_phone ~ '^\+[1-9][0-9]{7,14}$'),
  ref1_relation           text check (ref1_relation is null or char_length(ref1_relation) <= 60),
  ref2_name               text not null check (char_length(btrim(ref2_name)) between 2 and 120),
  ref2_phone              text not null check (ref2_phone ~ '^\+[1-9][0-9]{7,14}$'),
  ref2_relation           text check (ref2_relation is null or char_length(ref2_relation) <= 60),
  -- Consentimento (LGPD) e origem
  consent_text            text not null check (char_length(consent_text) between 20 and 1000),
  consent_at              timestamptz not null default now(),
  utm                     jsonb not null default '{}'::jsonb check (jsonb_typeof(utm) = 'object' and pg_column_size(utm) <= 4000),
  ip_hash                 text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),
  submit_token_hash       text check (submit_token_hash is null or submit_token_hash ~ '^[0-9a-f]{64}$'),
  submitted_at            timestamptz,
  -- Análise da locadora
  decided_by              uuid references public.profiles (id) on delete set null,
  decided_at              timestamptz,
  decision_note           text check (decision_note is null or char_length(decision_note) <= 1000),
  driver_id               uuid references public.drivers (id) on delete set null,
  -- E-mails enviados
  confirmation_sent_at    timestamptz,
  tenant_notified_at      timestamptz,
  decision_sent_at        timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint driver_leads_occupation_check check (not other_occupation or other_occupation_detail is not null),
  constraint driver_leads_decision_check check (status <> 'reprovado' or decision_note is not null)
);

comment on table public.driver_leads is 'Motoristas interessados vindos do link de cadastro dos anúncios (dados pessoais: LGPD).';
comment on column public.driver_leads.status is 'enviando = formulário recebido, documentos ainda subindo (não aparece para a locadora).';

create index driver_leads_tenant_status_idx on public.driver_leads (tenant_id, status, submitted_at desc);
create index driver_leads_listing_idx on public.driver_leads (listing_id);

create trigger driver_leads_set_updated_at before update on public.driver_leads
  for each row execute function private.set_updated_at();
create trigger driver_leads_audit after insert or update or delete on public.driver_leads
  for each row execute function private.audit_row_change();

alter table public.driver_leads enable row level security;
-- Só o administrador da locadora vê os interessados (pedido do usuário; minimização de acesso).
create policy driver_leads_select_admin on public.driver_leads for select to authenticated
  using ((select private.has_role('admin')) and status <> 'enviando');
create policy tenant_isolation on public.driver_leads as restrictive for all to authenticated
  using (tenant_id = (select private.current_tenant_id()))
  with check (tenant_id = (select private.current_tenant_id()));
create policy definer_access on public.driver_leads for all to rt_definer using (true) with check (true);
create policy definer_tenant on public.driver_leads as restrictive for all to rt_definer
  using (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
  with check (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null));
revoke all on public.driver_leads from anon;
revoke insert, update, delete, truncate on public.driver_leads from authenticated;
grant select on public.driver_leads to authenticated;
grant select, insert, update, delete on public.driver_leads to rt_definer;

create table public.driver_lead_files (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  lead_id      uuid not null references public.driver_leads (id) on delete cascade,
  kind         text not null check (kind in ('comprovante_residencia', 'cnh', 'prints_app', 'selfie_documento')),
  storage_path text not null unique check (storage_path ~ '^[0-9a-f-]{36}/[a-z_]+/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|pdf)$'),
  mime_type    text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes   integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at   timestamptz not null default now(),
  constraint driver_lead_files_path_check check (storage_path like lead_id::text || '/' || kind || '/%')
);
create index driver_lead_files_lead_idx on public.driver_lead_files (lead_id);

alter table public.driver_lead_files enable row level security;
create policy driver_lead_files_select_admin on public.driver_lead_files for select to authenticated
  using ((select private.has_role('admin')));
create policy tenant_isolation on public.driver_lead_files as restrictive for all to authenticated
  using (tenant_id = (select private.current_tenant_id()))
  with check (tenant_id = (select private.current_tenant_id()));
create policy definer_access on public.driver_lead_files for all to rt_definer using (true) with check (true);
create policy definer_tenant on public.driver_lead_files as restrictive for all to rt_definer
  using (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
  with check (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null));
revoke all on public.driver_lead_files from anon;
revoke insert, update, delete, truncate on public.driver_lead_files from authenticated;
grant select on public.driver_lead_files to authenticated;
grant select, insert, update, delete on public.driver_lead_files to rt_definer;

-- Limite de cadastros por conexão (só o hash do IP, nunca o IP).
create table private.driver_lead_attempts (
  ip_hash    text not null,
  created_at timestamptz not null default now()
);
create index driver_lead_attempts_ip_idx on private.driver_lead_attempts (ip_hash, created_at desc);
grant select, insert, delete on private.driver_lead_attempts to rt_definer;

-- -----------------------------------------------------------------------------
-- 3. Storage: bucket privado dos documentos ({interessado}/{tipo}/{uuid}.ext)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-leads', 'driver-leads', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

-- Leitura só pelo administrador da locadora; envio só por URL assinada (criada pelo servidor).
create policy storage_driver_leads_select on storage.objects for select to authenticated
  using (bucket_id = 'driver-leads' and (select private.has_role('admin')));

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
    when 'driver-leads' then
      return exists (select 1 from public.driver_leads where id = id1);
    else
      return false;
  end case;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Formulário público (chamado pelo servidor com a service role)
-- -----------------------------------------------------------------------------

-- Dados públicos do anúncio para o cabeçalho do formulário (nenhum dado pessoal).
create or replace function public.driver_signup_info(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'listing_id', l.id,
    'tenant_id', l.tenant_id,
    'accepting', l.active and private.tenant_has_access(l.tenant_id) and v.deleted_at is null and v.status <> 'vendido',
    'brand', v.brand,
    'model', v.model,
    'version', v.version,
    'manufacture_year', v.manufacture_year,
    'model_year', v.model_year,
    'fuel', v.fuel,
    'base_kind', coalesce(t.base_kind, 'carro'),
    'weekly_price', l.weekly_price,
    'deposit_amount', l.deposit_amount,
    'deposit_installments', l.deposit_installments,
    'deposit_installment_amount', l.deposit_installment_amount,
    'maintenance_by', l.maintenance_by,
    'insurance_by', l.insurance_by,
    'company_name', coalesce(nullif(btrim(cs.trade_name), ''), nullif(btrim(cs.legal_name), ''), 'Locadora'),
    'company_whatsapp', coalesce(cs.whatsapp, cs.phone),
    'logo_path', cs.logo_path
  )
    from public.vehicle_listings l
    join public.vehicles v on v.id = l.vehicle_id
    left join public.vehicle_types t on t.id = v.vehicle_type_id
    left join public.company_settings cs on cs.tenant_id = l.tenant_id
   where l.public_code = lower(btrim(p_code))
$$;

-- Cria o interessado (status "enviando") antes do envio dos documentos.
create or replace function public.driver_lead_create(p_code text, p_data jsonb, p_ip_hash text, p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  l record;
  v_id uuid;
  d jsonb := p_data;
begin
  select li.id, li.tenant_id, li.vehicle_id, li.active, v.brand, v.model, v.version, v.manufacture_year, v.model_year, v.status as vstatus, v.deleted_at
    into l
    from public.vehicle_listings li join public.vehicles v on v.id = li.vehicle_id
   where li.public_code = lower(btrim(p_code));
  if l.id is null then
    raise exception 'Anúncio não encontrado.' using errcode = 'P0002';
  end if;
  if not l.active or l.deleted_at is not null or l.vstatus = 'vendido' or not private.tenant_has_access(l.tenant_id) then
    raise exception 'Este anúncio não está mais recebendo cadastros.' using errcode = 'P0001';
  end if;

  delete from private.driver_lead_attempts where created_at < now() - interval '1 day';
  if p_ip_hash is not null
     and (select count(*) from private.driver_lead_attempts where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Muitos cadastros a partir desta conexão. Tente novamente mais tarde.' using errcode = 'RT429';
  end if;
  insert into private.driver_lead_attempts (ip_hash) values (coalesce(p_ip_hash, 'desconhecido'));

  insert into public.driver_leads (
    tenant_id, listing_id, vehicle_id, vehicle_label,
    full_name, rg, cpf, whatsapp, email, instagram,
    home_address, parking_same_as_home, parking_address,
    km_per_day, work_start, work_end, apps, app_experience, black_category, private_rides, has_garage,
    model_interest, can_afford, other_occupation, other_occupation_detail, ev_experience,
    ref1_name, ref1_phone, ref1_relation, ref2_name, ref2_phone, ref2_relation,
    consent_text, utm, ip_hash, submit_token_hash
  ) values (
    l.tenant_id, l.id, l.vehicle_id,
    concat_ws(' ', l.brand, l.model, l.version,
      case when l.manufacture_year = l.model_year then l.model_year::text else l.manufacture_year || '/' || l.model_year end),
    btrim(d ->> 'full_name'), btrim(d ->> 'rg'), d ->> 'cpf', d ->> 'whatsapp', lower(btrim(d ->> 'email')), nullif(d ->> 'instagram', ''),
    btrim(d ->> 'home_address'), coalesce((d ->> 'parking_same_as_home')::boolean, false), btrim(d ->> 'parking_address'),
    (d ->> 'km_per_day')::integer, (d ->> 'work_start')::time, (d ->> 'work_end')::time,
    array(select jsonb_array_elements_text(d -> 'apps')), d ->> 'app_experience',
    (d ->> 'black_category')::boolean, (d ->> 'private_rides')::boolean, (d ->> 'has_garage')::boolean,
    btrim(d ->> 'model_interest'), (d ->> 'can_afford')::boolean, (d ->> 'other_occupation')::boolean,
    nullif(btrim(d ->> 'other_occupation_detail'), ''), (d ->> 'ev_experience')::boolean,
    btrim(d ->> 'ref1_name'), d ->> 'ref1_phone', nullif(btrim(d ->> 'ref1_relation'), ''),
    btrim(d ->> 'ref2_name'), d ->> 'ref2_phone', nullif(btrim(d ->> 'ref2_relation'), ''),
    d ->> 'consent_text', coalesce(d -> 'utm', '{}'::jsonb), p_ip_hash, p_token_hash
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Conclui o cadastro depois do envio dos arquivos: registra os documentos e libera para a locadora.
-- Devolve o necessário para os e-mails (motorista e administradores da locadora).
create or replace function public.driver_lead_submit(p_lead uuid, p_token_hash text, p_files jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ld public.driver_leads;
  f jsonb;
  cs public.company_settings;
  v_admins jsonb;
begin
  select * into ld from public.driver_leads where id = p_lead for update;
  if ld.id is null or ld.status <> 'enviando' or ld.submit_token_hash is distinct from p_token_hash then
    raise exception 'Cadastro não encontrado ou já enviado.' using errcode = 'P0002';
  end if;
  if ld.created_at < now() - interval '1 day' then
    raise exception 'O envio expirou. Preencha o cadastro novamente.' using errcode = 'P0001';
  end if;
  for f in select * from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) loop
    insert into public.driver_lead_files (tenant_id, lead_id, kind, storage_path, mime_type, size_bytes)
    values (ld.tenant_id, ld.id, f ->> 'kind', f ->> 'path', f ->> 'mime_type', (f ->> 'size_bytes')::integer);
  end loop;
  if not exists (select 1 from public.driver_lead_files where lead_id = ld.id and kind = 'cnh')
     or not exists (select 1 from public.driver_lead_files where lead_id = ld.id and kind = 'comprovante_residencia') then
    raise exception 'Anexe a CNH e o comprovante de residência.' using errcode = '22023';
  end if;
  if (select count(*) from public.driver_lead_files where lead_id = ld.id and kind = 'prints_app') > 6 then
    raise exception 'Envie no máximo 6 prints do aplicativo.' using errcode = '22023';
  end if;

  update public.driver_leads set status = 'em_analise', submitted_at = now(), submit_token_hash = null where id = ld.id;

  select * into cs from public.company_settings where tenant_id = ld.tenant_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email, 'name', p.full_name)), '[]'::jsonb) into v_admins
    from public.profiles p where p.tenant_id = ld.tenant_id and p.role = 'admin' and p.active and p.email is not null;

  -- Aviso no sistema para cada administrador.
  insert into public.notifications (tenant_id, user_id, kind, title, body, link, entity_table, entity_id)
  select ld.tenant_id, (a ->> 'id')::uuid, 'driver_lead.new', 'Novo motorista interessado',
         ld.full_name || ' — ' || ld.vehicle_label, '/motoristas/interessados/' || ld.id, 'driver_leads', ld.id
    from jsonb_array_elements(v_admins) a;

  return jsonb_build_object(
    'lead_id', ld.id,
    'tenant_id', ld.tenant_id,
    'full_name', ld.full_name,
    'email', ld.email,
    'vehicle_label', ld.vehicle_label,
    'company_name', coalesce(nullif(btrim(cs.trade_name), ''), nullif(btrim(cs.legal_name), ''), 'Locadora'),
    'company_email', cs.email,
    'company_whatsapp', coalesce(cs.whatsapp, cs.phone),
    'admins', v_admins
  );
end;
$$;

-- Marca o envio de um e-mail (chamado pelo servidor depois do Resend aceitar).
create or replace function public.driver_lead_email_sent(p_lead uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.driver_leads
     set confirmation_sent_at = case when p_kind = 'confirmacao' then now() else confirmation_sent_at end,
         tenant_notified_at   = case when p_kind = 'locadora' then now() else tenant_notified_at end,
         decision_sent_at     = case when p_kind = 'decisao' then now() else decision_sent_at end
   where id = p_lead;
end;
$$;

revoke all on function
  public.driver_signup_info(text), public.driver_lead_create(text, jsonb, text, text),
  public.driver_lead_submit(uuid, text, jsonb), public.driver_lead_email_sent(uuid, text)
  from public, anon, authenticated;
grant execute on function
  public.driver_signup_info(text), public.driver_lead_create(text, jsonb, text, text),
  public.driver_lead_submit(uuid, text, jsonb), public.driver_lead_email_sent(uuid, text)
  to service_role;

-- -----------------------------------------------------------------------------
-- 5. Análise pela locadora (administrador)
-- -----------------------------------------------------------------------------
create or replace function public.driver_lead_decide(p_lead uuid, p_approve boolean, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ld public.driver_leads;
  cs public.company_settings;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not private.has_role('admin') then
    raise exception 'Somente administradores analisam os motoristas interessados.' using errcode = '42501';
  end if;
  select * into ld from public.driver_leads
   where id = p_lead and tenant_id = private.current_tenant_id() and status <> 'enviando' for update;
  if ld.id is null then
    raise exception 'Cadastro não encontrado.' using errcode = 'P0002';
  end if;
  if not p_approve and (v_note is null or char_length(v_note) < 5) then
    raise exception 'Informe ao motorista o motivo da reprovação.' using errcode = '22023';
  end if;
  if ld.status = (case when p_approve then 'aprovado' else 'reprovado' end)::public.driver_lead_status
     and ld.decision_note is not distinct from v_note then
    raise exception 'O cadastro já está com essa decisão.' using errcode = 'P0001';
  end if;
  update public.driver_leads
     set status = case when p_approve then 'aprovado' else 'reprovado' end::public.driver_lead_status,
         decision_note = v_note, decided_by = auth.uid(), decided_at = now(), decision_sent_at = null
   where id = ld.id;
  select * into cs from public.company_settings where tenant_id = ld.tenant_id;
  return jsonb_build_object(
    'lead_id', ld.id, 'full_name', ld.full_name, 'email', ld.email, 'vehicle_label', ld.vehicle_label,
    'approved', p_approve, 'note', v_note,
    'company_name', coalesce(nullif(btrim(cs.trade_name), ''), nullif(btrim(cs.legal_name), ''), 'Locadora'),
    'company_email', cs.email,
    'company_whatsapp', coalesce(cs.whatsapp, cs.phone)
  );
end;
$$;

-- Liga o interessado aprovado ao motorista cadastrado a partir dele.
create or replace function public.driver_lead_link_driver(p_lead uuid, p_driver uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception 'Somente administradores analisam os motoristas interessados.' using errcode = '42501';
  end if;
  update public.driver_leads set driver_id = p_driver
   where id = p_lead and tenant_id = private.current_tenant_id() and status = 'aprovado'
     and exists (select 1 from public.drivers d where d.id = p_driver and d.deleted_at is null);
  if not found then
    raise exception 'Cadastro aprovado ou motorista não encontrado.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.driver_lead_decide(uuid, boolean, text), public.driver_lead_link_driver(uuid, uuid) from public, anon;
grant execute on function public.driver_lead_decide(uuid, boolean, text), public.driver_lead_link_driver(uuid, uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. Limpeza: cadastros que não terminaram o envio dos documentos em 2 dias
-- -----------------------------------------------------------------------------
create or replace function private.driver_leads_cleanup()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.driver_leads where status = 'enviando' and created_at < now() - interval '2 days'
$$;
revoke all on function private.driver_leads_cleanup() from public, anon, authenticated;

do $$
begin
  perform cron.schedule('rodatrampo-interessados-limpeza', '40 5 * * *', 'select private.driver_leads_cleanup()');
exception when others then
  raise notice 'pg_cron indisponível (%); cadastros incompletos não serão limpos automaticamente.', sqlerrm;
end;
$$;

select private.assign_definer_owner();
