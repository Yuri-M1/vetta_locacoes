-- =============================================================================
-- Rodatrampo — anúncio de veículo para locação (01/01/2027)
--
-- No cadastro do veículo (aba Anúncio) a locadora informa as condições da locação: valor
-- semanal, caução e em quantas parcelas ele pode ser dividido, e quem paga manutenção e seguro
-- (locador, motorista ou divididos). Com esses dados o sistema monta a arte do anúncio (modelo
-- fixo, sem IA, desenhada no navegador com a foto real do veículo) e a locadora pede a
-- publicação no Instagram @rodatrampo. A publicação só acontece depois da aprovação da
-- administração da plataforma (/admin/anuncios), que envia a imagem ao feed pela Graph API.
-- =============================================================================

create type public.cost_responsibility as enum ('locador', 'motorista', 'dividido');
create type public.listing_post_status as enum ('pendente', 'publicando', 'publicada', 'recusada', 'falhou', 'cancelada');

-- -----------------------------------------------------------------------------
-- 1. Condições do anúncio (uma por veículo)
-- -----------------------------------------------------------------------------
create table public.vehicle_listings (
  id                         uuid primary key default gen_random_uuid(),
  tenant_id                  uuid not null default private.insert_tenant_id() references public.tenants (id) on delete cascade,
  vehicle_id                 uuid not null references public.vehicles (id) on delete cascade,
  weekly_price               numeric(14, 2) not null check (weekly_price > 0 and weekly_price <= 100000),
  deposit_amount             numeric(14, 2) not null default 0 check (deposit_amount >= 0 and deposit_amount <= 1000000),
  deposit_installments       smallint not null default 1 check (deposit_installments between 1 and 24),
  -- Valor de cada parcela do caução: cálculo oficial no banco (arredondado ao centavo).
  deposit_installment_amount numeric(14, 2) generated always as (round(deposit_amount / deposit_installments, 2)) stored,
  maintenance_by             public.cost_responsibility not null,
  insurance_by               public.cost_responsibility not null,
  notes                      text check (notes is null or char_length(notes) <= 500),
  active                     boolean not null default true,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  created_by                 uuid references public.profiles (id) on delete set null,
  updated_by                 uuid references public.profiles (id) on delete set null,
  constraint vehicle_listings_deposit_installments check (deposit_amount > 0 or deposit_installments = 1)
);

comment on table public.vehicle_listings is 'Condições de locação anunciadas do veículo (semana, caução, manutenção e seguro).';
comment on column public.vehicle_listings.deposit_installments is 'Em quantas parcelas o caução pode ser dividido (1 = à vista).';
comment on column public.vehicle_listings.maintenance_by is 'Quem paga a manutenção: locador, motorista ou dividido.';
comment on column public.vehicle_listings.insurance_by is 'Quem paga o seguro: locador, motorista ou dividido.';
comment on column public.vehicle_listings.notes is 'Observações que entram na legenda da publicação.';

create unique index vehicle_listings_vehicle_key on public.vehicle_listings (vehicle_id);
create index vehicle_listings_tenant_idx on public.vehicle_listings (tenant_id);

-- Autor, datas e veículo: o veículo não muda e precisa estar na frota (não excluído nem vendido).
create or replace function private.vehicle_listings_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
    new.updated_by := new.created_by;
  else
    if new.vehicle_id is distinct from old.vehicle_id or new.tenant_id is distinct from old.tenant_id then
      raise exception 'O anúncio não pode mudar de veículo.' using errcode = '22023';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_by := coalesce((select auth.uid()), new.updated_by);
  end if;
  new.notes := nullif(btrim(new.notes), '');
  if not exists (select 1 from public.vehicles v
                  where v.id = new.vehicle_id and v.tenant_id = new.tenant_id
                    and v.deleted_at is null and v.status <> 'vendido') then
    raise exception 'Veículo não encontrado, excluído ou vendido.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.vehicle_listings_guard() from public, anon;

create trigger vehicle_listings_guard before insert or update on public.vehicle_listings
  for each row execute function private.vehicle_listings_guard();
create trigger vehicle_listings_set_updated_at before update on public.vehicle_listings
  for each row execute function private.set_updated_at();
create trigger vehicle_listings_audit after insert or update on public.vehicle_listings
  for each row execute function private.audit_row_change();

alter table public.vehicle_listings enable row level security;
create policy vehicle_listings_select_staff on public.vehicle_listings for select to authenticated
  using ((select private.is_staff()));
create policy vehicle_listings_insert_manager on public.vehicle_listings for insert to authenticated
  with check ((select private.has_role('admin', 'gerente')));
create policy vehicle_listings_update_manager on public.vehicle_listings for update to authenticated
  using ((select private.has_role('admin', 'gerente')))
  with check ((select private.has_role('admin', 'gerente')));
create policy tenant_isolation on public.vehicle_listings as restrictive for all to authenticated
  using (tenant_id = (select private.current_tenant_id()))
  with check (tenant_id = (select private.current_tenant_id()));
create policy definer_access on public.vehicle_listings for all to rt_definer using (true) with check (true);
create policy definer_tenant on public.vehicle_listings as restrictive for all to rt_definer
  using (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
  with check (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null));
-- Sem DELETE: o anúncio é desativado (active = false), preservando o histórico das publicações.
revoke all on public.vehicle_listings from anon;
revoke delete, truncate on public.vehicle_listings from authenticated;
grant select, insert, update on public.vehicle_listings to authenticated;
grant select, insert, update, delete on public.vehicle_listings to rt_definer;

-- -----------------------------------------------------------------------------
-- 2. Pedidos de publicação no Instagram @rodatrampo
-- -----------------------------------------------------------------------------
create table public.listing_posts (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null default private.insert_tenant_id() references public.tenants (id) on delete cascade,
  listing_id         uuid not null references public.vehicle_listings (id) on delete cascade,
  vehicle_id         uuid not null references public.vehicles (id) on delete cascade,
  -- Arte JPEG no bucket privado "vehicles": {veículo}/anuncios/{uuid}.jpg
  image_path         text not null check (image_path ~ '^[0-9a-f-]{36}/anuncios/[0-9a-f-]{36}\.jpg$'),
  caption            text not null check (char_length(caption) between 10 and 2200),
  -- Fotografia dos valores no momento do pedido (o que a arte e a legenda mostram).
  snapshot           jsonb not null,
  status             public.listing_post_status not null default 'pendente',
  requested_by       uuid references public.profiles (id) on delete set null,
  requested_at       timestamptz not null default now(),
  reviewed_by        uuid references auth.users (id) on delete set null,
  reviewed_at        timestamptz,
  review_note        text check (review_note is null or char_length(review_note) <= 500),
  attempts           smallint not null default 0,
  instagram_media_id text check (instagram_media_id is null or instagram_media_id ~ '^[0-9]{1,40}$'),
  permalink          text check (permalink is null or (char_length(permalink) <= 300 and permalink ~ '^https://')),
  published_at       timestamptz,
  error              text check (error is null or char_length(error) <= 500),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

comment on table public.listing_posts is 'Pedidos de publicação do anúncio no Instagram @rodatrampo (aprovados pela plataforma).';

create index listing_posts_listing_idx on public.listing_posts (listing_id, requested_at desc);
create index listing_posts_status_idx on public.listing_posts (status, requested_at);
-- Um pedido em andamento por anúncio.
create unique index listing_posts_one_open on public.listing_posts (listing_id) where status in ('pendente', 'publicando');

create trigger listing_posts_set_updated_at before update on public.listing_posts
  for each row execute function private.set_updated_at();
-- Ações da locadora pelo gatilho de auditoria; as da plataforma (que não pertence a nenhuma
-- locadora) ficam no registro da plataforma (private.platform_log), como no resto do painel.
create trigger listing_posts_audit after insert or update on public.listing_posts
  for each row when (not private.is_platform_admin()) execute function private.audit_row_change();

alter table public.listing_posts enable row level security;
create policy listing_posts_select_staff on public.listing_posts for select to authenticated
  using ((select private.is_staff()));
create policy tenant_isolation on public.listing_posts as restrictive for all to authenticated
  using (tenant_id = (select private.current_tenant_id()))
  with check (tenant_id = (select private.current_tenant_id()));
create policy definer_access on public.listing_posts for all to rt_definer using (true) with check (true);
create policy definer_tenant on public.listing_posts as restrictive for all to rt_definer
  using (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
  with check (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null));
-- Gravação só pelas funções abaixo.
revoke all on public.listing_posts from anon;
revoke insert, update, delete, truncate on public.listing_posts from authenticated;
grant select on public.listing_posts to authenticated;
grant select, insert, update, delete on public.listing_posts to rt_definer;

-- -----------------------------------------------------------------------------
-- 3. Dados da arte (anúncio + veículo + locadora), com a RLS de quem consulta
-- -----------------------------------------------------------------------------
create or replace function public.vehicle_listing_ad(p_vehicle uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'listing_id', l.id,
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
comment on function public.vehicle_listing_ad(uuid) is 'Dados usados na arte e na legenda do anúncio do veículo.';
revoke all on function public.vehicle_listing_ad(uuid) from public, anon;
grant execute on function public.vehicle_listing_ad(uuid) to authenticated, rt_definer;

-- -----------------------------------------------------------------------------
-- 4. Locadora: pedir e cancelar a publicação
-- -----------------------------------------------------------------------------
create or replace function public.listing_post_request(p_listing uuid, p_image_path text, p_caption text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.vehicle_listings;
  v_status public.vehicle_status;
  v_snapshot jsonb;
  v_id uuid;
begin
  if not private.has_role('admin', 'gerente') then
    raise exception 'Somente administradores e gerentes pedem a publicação do anúncio.' using errcode = '42501';
  end if;
  select * into l from public.vehicle_listings where id = p_listing and tenant_id = private.current_tenant_id();
  if l.id is null then
    raise exception 'Anúncio não encontrado.' using errcode = 'P0002';
  end if;
  if not l.active then
    raise exception 'Reative o anúncio antes de pedir a publicação.' using errcode = 'P0001';
  end if;
  select status into v_status from public.vehicles where id = l.vehicle_id and deleted_at is null;
  if v_status is distinct from 'disponivel' then
    raise exception 'Só é possível anunciar veículo disponível.' using errcode = 'P0001';
  end if;
  if p_image_path is null or split_part(p_image_path, '/', 1) <> l.vehicle_id::text
     or p_image_path !~ '^[0-9a-f-]{36}/anuncios/[0-9a-f-]{36}\.jpg$' then
    raise exception 'Imagem do anúncio inválida.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_caption, ''))) < 10 then
    raise exception 'Legenda da publicação inválida.' using errcode = '22023';
  end if;
  if exists (select 1 from public.listing_posts p where p.listing_id = l.id and p.status in ('pendente', 'publicando')) then
    raise exception 'Já existe um pedido de publicação em análise para este veículo.' using errcode = 'P0001';
  end if;

  v_snapshot := public.vehicle_listing_ad(l.vehicle_id);
  insert into public.listing_posts (tenant_id, listing_id, vehicle_id, image_path, caption, snapshot, requested_by)
  values (l.tenant_id, l.id, l.vehicle_id, p_image_path, btrim(p_caption), v_snapshot, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.listing_post_cancel(p_post uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin', 'gerente') then
    raise exception 'Somente administradores e gerentes cancelam o pedido de publicação.' using errcode = '42501';
  end if;
  update public.listing_posts
     set status = 'cancelada'
   where id = p_post and tenant_id = private.current_tenant_id() and status = 'pendente';
  if not found then
    raise exception 'Pedido não encontrado ou já analisado.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.listing_post_request(uuid, text, text), public.listing_post_cancel(uuid) from public, anon;
grant execute on function public.listing_post_request(uuid, text, text), public.listing_post_cancel(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Plataforma: fila de aprovação e resultado da publicação
-- -----------------------------------------------------------------------------
create or replace function public.platform_listing_posts(p_status text default 'pendente', p_limit integer default 50)
returns table (
  id uuid, tenant_id uuid, tenant_name text, vehicle_id uuid, status public.listing_post_status,
  image_path text, caption text, snapshot jsonb, requested_by_name text, requested_at timestamptz,
  reviewed_at timestamptz, review_note text, attempts smallint, permalink text, published_at timestamptz, error text,
  vehicle_status public.vehicle_status
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select p.id, p.tenant_id, t.name, p.vehicle_id, p.status, p.image_path, p.caption, p.snapshot,
         pr.full_name, p.requested_at, p.reviewed_at, p.review_note, p.attempts, p.permalink, p.published_at, p.error,
         v.status
    from public.listing_posts p
    join public.tenants t on t.id = p.tenant_id
    left join public.profiles pr on pr.id = p.requested_by
    left join public.vehicles v on v.id = p.vehicle_id
   where case coalesce(p_status, 'pendente')
           when 'pendente' then p.status in ('pendente', 'publicando', 'falhou')
           when 'publicada' then p.status = 'publicada'
           when 'recusada' then p.status in ('recusada', 'cancelada')
           else true
         end
   order by case when p.status in ('pendente', 'publicando', 'falhou') then p.requested_at end asc nulls last,
            coalesce(p.published_at, p.reviewed_at, p.requested_at) desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

create or replace function public.platform_listing_pending_count()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return (select count(*)::integer from public.listing_posts where status in ('pendente', 'falhou'));
end;
$$;

create or replace function public.platform_listing_post_reject(p_post uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  perform private.require_platform_admin();
  if char_length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'Informe o motivo da recusa.' using errcode = '22023';
  end if;
  update public.listing_posts
     set status = 'recusada', reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(btrim(p_note), 500)
   where id = p_post and status in ('pendente', 'falhou')
  returning tenant_id into v_tenant;
  if v_tenant is null then
    raise exception 'Pedido não encontrado ou já analisado.' using errcode = 'P0002';
  end if;
  perform private.platform_log('platform.listing_reject', v_tenant, jsonb_build_object('post_id', p_post, 'note', p_note));
end;
$$;

-- Aprovação: reserva o pedido para publicar (pendente, falhou ou "publicando" parado há mais de
-- 10 minutos). A legenda pode ser ajustada pela plataforma. Devolve o que o servidor envia ao Instagram.
create or replace function public.platform_listing_post_claim(p_post uuid, p_caption text default null)
returns table (id uuid, tenant_id uuid, image_path text, caption text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  p public.listing_posts;
  v_status public.vehicle_status;
begin
  perform private.require_platform_admin();
  select * into p from public.listing_posts x where x.id = p_post for update;
  if p.id is null or not (p.status in ('pendente', 'falhou')
                          or (p.status = 'publicando' and p.updated_at < now() - interval '10 minutes')) then
    raise exception 'Pedido não encontrado, já publicado ou em publicação.' using errcode = 'P0002';
  end if;
  select v.status into v_status from public.vehicles v where v.id = p.vehicle_id and v.deleted_at is null;
  if v_status is distinct from 'disponivel' then
    raise exception 'O veículo não está mais disponível para locação. Recuse o pedido.' using errcode = 'P0001';
  end if;
  if p_caption is not null and char_length(btrim(p_caption)) not between 10 and 2200 then
    raise exception 'A legenda precisa ter de 10 a 2.200 caracteres.' using errcode = '22023';
  end if;
  update public.listing_posts x
     set status = 'publicando', reviewed_by = auth.uid(), reviewed_at = now(), attempts = x.attempts + 1,
         caption = coalesce(nullif(btrim(p_caption), ''), x.caption), error = null
   where x.id = p.id
  returning x.id, x.tenant_id, x.image_path, x.caption into id, tenant_id, image_path, caption;
  perform private.platform_log('platform.listing_approve', p.tenant_id, jsonb_build_object('post_id', p.id));
  return next;
end;
$$;

create or replace function public.platform_listing_post_result(
  p_post uuid, p_media_id text default null, p_permalink text default null, p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  perform private.require_platform_admin();
  if p_media_id is not null then
    update public.listing_posts
       set status = 'publicada', instagram_media_id = p_media_id, permalink = p_permalink, published_at = now(), error = null
     where id = p_post and status = 'publicando'
    returning tenant_id into v_tenant;
  else
    update public.listing_posts
       set status = 'falhou', error = left(coalesce(nullif(btrim(p_error), ''), 'Falha sem detalhe.'), 500)
     where id = p_post and status = 'publicando'
    returning tenant_id into v_tenant;
  end if;
  if v_tenant is null then
    raise exception 'Pedido não está em publicação.' using errcode = 'P0002';
  end if;
  perform private.platform_log(case when p_media_id is not null then 'platform.listing_published' else 'platform.listing_failed' end,
    v_tenant, jsonb_build_object('post_id', p_post, 'media_id', p_media_id, 'error', left(p_error, 200)));
end;
$$;

revoke all on function
  public.platform_listing_posts(text, integer), public.platform_listing_pending_count(),
  public.platform_listing_post_reject(uuid, text), public.platform_listing_post_claim(uuid, text),
  public.platform_listing_post_result(uuid, text, text, text)
  from public, anon;
grant execute on function
  public.platform_listing_posts(text, integer), public.platform_listing_pending_count(),
  public.platform_listing_post_reject(uuid, text), public.platform_listing_post_claim(uuid, text),
  public.platform_listing_post_result(uuid, text, text, text)
  to authenticated;

select private.assign_definer_owner();
