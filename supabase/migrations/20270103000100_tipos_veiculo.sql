-- =============================================================================
-- Rodatrampo — tipos de veículo (23/12/2026)
--
-- A frota deixa de ser só de carros de passeio: motos e utilitários de entrega também são
-- locados. Os tipos são uma lista configurável (Configurações > Tipos de veículo), com três
-- tipos iniciais. Cada tipo tem uma categoria base (carro, moto, utilitário ou caminhão), que
-- escolhe o ícone e a tabela FIPE consultada nas simulações.
-- Veículos e simulações passam a ter um tipo (padrão: o primeiro tipo ativo).
-- =============================================================================

create type public.vehicle_base_kind as enum ('carro', 'moto', 'utilitario', 'caminhao');

create table public.vehicle_types (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  description text check (description is null or char_length(description) <= 300),
  base_kind   public.vehicle_base_kind not null default 'carro',
  sort_order  smallint not null default 100 check (sort_order between 0 and 9999),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.vehicle_types is 'Tipos de veículo da frota (passeio, moto, utilitário…), configuráveis.';
comment on column public.vehicle_types.base_kind is 'Categoria base: escolhe o ícone e a tabela FIPE (carros, motos ou caminhões).';

create unique index vehicle_types_name_key on public.vehicle_types (private.normalize_search(name));

-- Nome e descrição sem espaços nas pontas (o índice único compara o texto normalizado).
create or replace function private.vehicle_types_trim()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.description := nullif(btrim(new.description), '');
  return new;
end;
$$;
revoke all on function private.vehicle_types_trim() from public, anon;

create trigger vehicle_types_trim
  before insert or update on public.vehicle_types
  for each row execute function private.vehicle_types_trim();

create trigger vehicle_types_set_updated_at
  before update on public.vehicle_types
  for each row execute function private.set_updated_at();

create trigger vehicle_types_audit
  after insert or update on public.vehicle_types
  for each row execute function private.audit_row_change();

alter table public.vehicle_types enable row level security;

create policy vehicle_types_select_staff on public.vehicle_types
  for select to authenticated using ((select private.is_staff()));
create policy vehicle_types_insert_manager on public.vehicle_types
  for insert to authenticated with check ((select private.has_role('admin', 'gerente')));
create policy vehicle_types_update_manager on public.vehicle_types
  for update to authenticated
  using ((select private.has_role('admin', 'gerente')))
  with check ((select private.has_role('admin', 'gerente')));
-- Sem DELETE: tipos são desativados para preservar o histórico dos veículos e simulações.

revoke all on public.vehicle_types from anon;
revoke delete, truncate on public.vehicle_types from authenticated;
grant select, insert, update on public.vehicle_types to authenticated;

-- Dados iniciais (referência do sistema, não demonstração)
insert into public.vehicle_types (name, description, base_kind, sort_order) values
  ('Veículo de passeio', 'Carros de passeio para motoristas de aplicativo.', 'carro', 10),
  ('Moto', 'Motocicletas para entregas e mototáxi por aplicativo.', 'moto', 20),
  ('Veículo utilitário', 'Vans, furgões e picapes para entregas.', 'utilitario', 30);

-- Tipo padrão: o primeiro tipo ativo na ordem de exibição.
create or replace function private.default_vehicle_type()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.vehicle_types where active order by sort_order, name limit 1
$$;
revoke all on function private.default_vehicle_type() from public, anon;
grant execute on function private.default_vehicle_type() to authenticated, service_role;

-- Um tipo desativado continua nos registros antigos, mas não entra em cadastro novo nem em troca.
create or replace function private.guard_vehicle_type_active()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.vehicle_type_id is null then
    raise exception 'Selecione o tipo de veículo.' using errcode = '23502';
  end if;
  if (tg_op = 'INSERT' or new.vehicle_type_id is distinct from old.vehicle_type_id)
     and not exists (select 1 from public.vehicle_types t where t.id = new.vehicle_type_id and t.active) then
    raise exception 'Tipo de veículo inativo ou inexistente.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_vehicle_type_active() from public, anon;

-- Veículos ----------------------------------------------------------------------
alter table public.vehicles add column vehicle_type_id uuid references public.vehicle_types (id) on delete restrict;
update public.vehicles set vehicle_type_id = (select id from public.vehicle_types where base_kind = 'carro' order by sort_order limit 1);
alter table public.vehicles
  alter column vehicle_type_id set default private.default_vehicle_type(),
  alter column vehicle_type_id set not null;
create index vehicles_vehicle_type_idx on public.vehicles (vehicle_type_id);
comment on column public.vehicles.vehicle_type_id is 'Tipo de veículo (Configurações > Tipos de veículo).';

create trigger vehicles_guard_type
  before insert or update of vehicle_type_id on public.vehicles
  for each row execute function private.guard_vehicle_type_active();

-- Simulações --------------------------------------------------------------------
alter table public.rental_simulations add column vehicle_type_id uuid references public.vehicle_types (id) on delete restrict;
update public.rental_simulations set vehicle_type_id = (select id from public.vehicle_types where base_kind = 'carro' order by sort_order limit 1);
alter table public.rental_simulations
  alter column vehicle_type_id set default private.default_vehicle_type(),
  alter column vehicle_type_id set not null;
create index rental_simulations_vehicle_type_idx on public.rental_simulations (vehicle_type_id);

create trigger rental_simulations_guard_type
  before insert or update of vehicle_type_id on public.rental_simulations
  for each row execute function private.guard_vehicle_type_active();

-- Comparação por tipo: médias dos resultados oficiais de cada simulação.
create view public.rental_simulation_type_summary
with (security_invoker = true)
as
select t.id as vehicle_type_id,
       t.name as vehicle_type_name,
       t.base_kind,
       count(*)::integer as simulations,
       round(avg(r.profit_month), 2) as avg_profit_month,
       round(avg(r.roi_month_pct), 2) as avg_roi_month_pct,
       round(max(r.roi_month_pct), 2) as best_roi_month_pct,
       round(avg(s.purchase_price), 2) as avg_purchase_price,
       round(avg(s.weekly_rent), 2) as avg_weekly_rent,
       min(r.payback_months) as best_payback_months,
       round(avg(r.benchmark_diff_month), 2) as avg_benchmark_diff_month
  from public.rental_simulations s
  join public.rental_simulation_results r on r.id = s.id
  join public.vehicle_types t on t.id = s.vehicle_type_id
 group by t.id, t.name, t.base_kind;
comment on view public.rental_simulation_type_summary is 'Médias das simulações de locação por tipo de veículo.';
revoke all on public.rental_simulation_type_summary from anon;
grant select on public.rental_simulation_type_summary to authenticated;

-- Aplicativos de entrega no cadastro do motorista -------------------------------
alter table public.drivers drop constraint if exists drivers_apps_check;
alter table public.drivers add constraint drivers_apps_check
  check (apps <@ array['uber', '99', 'indrive', 'ifood', 'rappi', 'lalamove', 'loggi', 'mercado_livre', 'outros']);

-- Manutenção típica de moto -----------------------------------------------------
insert into public.maintenance_categories (name, description, kind, interval_km, interval_months)
select 'Kit relação', 'Corrente, coroa e pinhão (motos).', 'preventiva', 15000, null
 where not exists (select 1 from public.maintenance_categories where private.normalize_search(name) = private.normalize_search('Kit relação'));

comment on table public.company_settings is 'Dados do locador usados automaticamente em contratos, recibos e documentos.';
