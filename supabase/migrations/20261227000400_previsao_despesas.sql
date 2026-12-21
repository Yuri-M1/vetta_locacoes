-- =============================================================================
-- Ajustes pós-implantação (parte 4): despesas recorrentes, manutenções
-- previstas e previsão de resultado.
--  * Despesas do veículo (seguro, rastreador...) podem ser pontuais ou
--    recorrentes (semanais/mensais). A recorrência gera os lançamentos futuros
--    em `expenses` (12 meses à frente, renovados diariamente), e cada lançamento
--    é pago, editado ou cancelado individualmente.
--  * Manutenções futuras ficam em `planned_maintenances` (não são despesa
--    realizada: não entram em finance_summary). Ao registrar a manutenção com a
--    previsão vinculada, a previsão é dada como realizada.
--  * public.finance_forecast: resultado previsto por mês = receita contratada
--    - manutenções realizadas - manutenções previstas - despesas operacionais.
-- =============================================================================

create type public.expense_frequency as enum ('semanal', 'mensal');
create type public.planned_maintenance_status as enum ('prevista', 'realizada', 'cancelada');

-- -----------------------------------------------------------------------------
-- Despesas recorrentes
-- -----------------------------------------------------------------------------
create table public.expense_recurrences (
  id             uuid primary key default gen_random_uuid(),
  number         bigint generated always as identity unique,
  category       public.expense_category not null,
  vehicle_id     uuid references public.vehicles (id) on delete restrict,
  description    text not null check (char_length(btrim(description)) between 3 and 300),
  amount         numeric(14, 2) not null check (amount > 0 and amount <= 1000000),
  frequency      public.expense_frequency not null,
  start_date     date not null,
  end_date       date,
  payment_method public.payment_method,
  supplier       text check (supplier is null or char_length(supplier) <= 150),
  notes          text check (notes is null or char_length(notes) <= 2000),
  created_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint expense_recurrences_end_check check (end_date is null or end_date >= start_date)
);

comment on table public.expense_recurrences is
  'Despesas que se repetem (seguro, rastreador...). Gera os lançamentos em expenses até 12 meses à frente. Gravada só por RPC.';

create index expense_recurrences_vehicle_idx on public.expense_recurrences (vehicle_id) where vehicle_id is not null;

alter table public.expenses
  add column recurrence_id uuid references public.expense_recurrences (id) on delete restrict;
comment on column public.expenses.recurrence_id is 'Recorrência que gerou o lançamento (nulo = despesa pontual).';
create unique index expenses_recurrence_date_key on public.expenses (recurrence_id, competence_date) where recurrence_id is not null;

create trigger expense_recurrences_set_updated_at before update on public.expense_recurrences
  for each row execute function private.set_updated_at();
create trigger expense_recurrences_audit after insert or update on public.expense_recurrences
  for each row execute function private.audit_row_change();

alter table public.expense_recurrences enable row level security;
create policy expense_recurrences_select_finance on public.expense_recurrences
  for select to authenticated using ((select private.has_role('admin', 'gerente')));
revoke all on public.expense_recurrences from anon;
revoke insert, update, delete, truncate on public.expense_recurrences from authenticated;

-- Data da k-ésima ocorrência (k = 0 é o início). Mensal: mesmo dia do mês do
-- início; em meses mais curtos, o último dia (31/01 → 28/02 → 31/03).
create or replace function private.recurrence_date(p_start date, p_frequency public.expense_frequency, p_k integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select case p_frequency
           when 'semanal' then p_start + 7 * p_k
           else (p_start + make_interval(months => p_k))::date
         end;
$$;

-- Gera os lançamentos que faltam até o horizonte (término ou hoje + 12 meses).
-- Idempotente: lançamentos já existentes (inclusive cancelados) não são recriados.
create or replace function private.expense_recurrence_fill(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.expense_recurrences;
  v_horizon date;
  v_count integer;
begin
  select * into r from public.expense_recurrences where id = p_id;
  if not found then
    return 0;
  end if;
  v_horizon := (private.today_br() + interval '12 months')::date;
  if r.end_date is not null and r.end_date < v_horizon then
    v_horizon := r.end_date;
  end if;

  insert into public.expenses (category, vehicle_id, description, competence_date, due_date, amount, status,
                               payment_method, supplier, recurrence_id, created_by)
  select r.category, r.vehicle_id, r.description, s.d, s.d, r.amount, 'pendente', r.payment_method, r.supplier, r.id, r.created_by
    from (select private.recurrence_date(r.start_date, r.frequency, k) as d from generate_series(0, 1000) k) s
   where s.d <= v_horizon
  on conflict (recurrence_id, competence_date) where recurrence_id is not null do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function private.expense_recurrences_fill_all()
returns integer
language sql
security definer
set search_path = ''
as $$
  select coalesce(sum(private.expense_recurrence_fill(id)), 0)::integer
    from public.expense_recurrences
   where end_date is null or end_date >= private.today_br();
$$;

-- Criação (p_id nulo) ou alteração. Periodicidade e início não mudam depois de
-- criada. Lançamentos futuros ainda pendentes acompanham as novas condições;
-- os posteriores a um novo término são cancelados.
create or replace function public.expense_recurrence_save(
  p_id uuid,
  p_category public.expense_category,
  p_vehicle uuid,
  p_description text,
  p_amount numeric,
  p_frequency public.expense_frequency,
  p_start date,
  p_end date,
  p_method public.payment_method,
  p_supplier text,
  p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.expense_recurrences;
  v_id uuid := p_id;
  v_today date := private.today_br();
  v_description text := btrim(coalesce(p_description, ''));
begin
  perform private.require_finance();
  if p_category is null or p_frequency is null then
    raise exception 'Informe a categoria e a periodicidade.' using errcode = '22023';
  end if;
  if char_length(v_description) not between 3 and 300 then
    raise exception 'Informe a descrição (3 a 300 caracteres).' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then
    raise exception 'Informe um valor maior que zero.' using errcode = '22023';
  end if;
  if p_start is null then
    raise exception 'Informe a data do primeiro lançamento.' using errcode = '22023';
  end if;
  if p_end is not null and p_end < p_start then
    raise exception 'O término não pode ser anterior ao primeiro lançamento.' using errcode = '22023';
  end if;
  if p_end is not null and p_end > p_start + 3660 then
    raise exception 'O prazo máximo é de 10 anos.' using errcode = '22023';
  end if;
  if p_vehicle is not null and not exists (select 1 from public.vehicles where id = p_vehicle and deleted_at is null) then
    raise exception 'Veículo não encontrado.' using errcode = '23503';
  end if;

  if p_id is null then
    if p_start < v_today - 90 then
      raise exception 'O primeiro lançamento pode ser no máximo 90 dias antes de hoje. Registre despesas mais antigas como pontuais.' using errcode = '22023';
    end if;
    insert into public.expense_recurrences (category, vehicle_id, description, amount, frequency, start_date, end_date,
                                            payment_method, supplier, notes)
    values (p_category, p_vehicle, v_description, round(p_amount, 2), p_frequency, p_start, p_end, p_method,
            nullif(btrim(p_supplier), ''), nullif(btrim(p_notes), ''))
    returning id into v_id;
  else
    select * into r from public.expense_recurrences where id = p_id for update;
    if not found then
      raise exception 'Recorrência não encontrada.' using errcode = 'P0002';
    end if;
    if r.frequency <> p_frequency or r.start_date <> p_start then
      raise exception 'A periodicidade e o primeiro lançamento não mudam. Encerre esta recorrência e crie outra.' using errcode = 'P0001';
    end if;
    update public.expense_recurrences
       set category = p_category, vehicle_id = p_vehicle, description = v_description, amount = round(p_amount, 2),
           end_date = p_end, payment_method = p_method, supplier = nullif(btrim(p_supplier), ''),
           notes = nullif(btrim(p_notes), ''), updated_by = (select auth.uid())
     where id = p_id;
    update public.expenses
       set category = p_category, vehicle_id = p_vehicle, description = v_description, amount = round(p_amount, 2),
           payment_method = p_method, supplier = nullif(btrim(p_supplier), '')
     where recurrence_id = p_id and status = 'pendente' and competence_date >= v_today;
    if p_end is not null then
      update public.expenses
         set status = 'cancelado', cancel_reason = format('Recorrência encerrada em %s.', to_char(p_end, 'DD/MM/YYYY'))
       where recurrence_id = p_id and status = 'pendente' and competence_date > p_end;
    end if;
  end if;

  perform private.expense_recurrence_fill(v_id);
  return v_id;
end;
$$;

-- Encerra a recorrência: nenhum lançamento depois de p_end (pendentes cancelados).
create or replace function public.expense_recurrence_end(p_id uuid, p_end date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.expense_recurrences;
  v_count integer;
begin
  perform private.require_finance();
  select * into r from public.expense_recurrences where id = p_id for update;
  if not found then
    raise exception 'Recorrência não encontrada.' using errcode = 'P0002';
  end if;
  if p_end is null then
    raise exception 'Informe a data de término.' using errcode = '22023';
  end if;
  if p_end < r.start_date then
    raise exception 'O término não pode ser anterior ao primeiro lançamento (%).', to_char(r.start_date, 'DD/MM/YYYY') using errcode = '22023';
  end if;
  update public.expense_recurrences set end_date = p_end, updated_by = (select auth.uid()) where id = p_id;
  update public.expenses
     set status = 'cancelado', cancel_reason = format('Recorrência encerrada em %s.', to_char(p_end, 'DD/MM/YYYY'))
   where recurrence_id = p_id and status = 'pendente' and competence_date > p_end;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Renovação diária do horizonte de 12 meses (pg_cron, 03h30 de Brasília).
do $$
begin
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('vetta-despesas-recorrentes', '30 6 * * *', 'select private.expense_recurrences_fill_all()');
exception when others then
  raise notice 'pg_cron indisponível (%); os lançamentos recorrentes serão renovados ao salvar a recorrência.', sqlerrm;
end;
$$;

-- -----------------------------------------------------------------------------
-- Manutenções previstas
-- -----------------------------------------------------------------------------
create table public.planned_maintenances (
  id               uuid primary key default gen_random_uuid(),
  number           bigint generated always as identity unique,
  vehicle_id       uuid not null references public.vehicles (id) on delete restrict,
  category_id      uuid not null references public.maintenance_categories (id) on delete restrict,
  kind             public.maintenance_kind not null,
  description      text not null check (char_length(btrim(description)) between 3 and 500),
  planned_date     date not null,
  planned_km       integer check (planned_km is null or planned_km between 0 and 3000000),
  estimated_amount numeric(14, 2) not null default 0 check (estimated_amount >= 0 and estimated_amount <= 1000000),
  supplier         text check (supplier is null or char_length(supplier) <= 150),
  notes            text check (notes is null or char_length(notes) <= 2000),
  status           public.planned_maintenance_status not null default 'prevista',
  cancel_reason    text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  canceled_at      timestamptz,
  realized_at      timestamptz,
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint planned_maintenances_cancel_check check (status <> 'cancelada' or cancel_reason is not null)
);

comment on table public.planned_maintenances is
  'Manutenções futuras com custo estimado (previsão de despesas). Não são despesa realizada; viram realizadas ao registrar a manutenção vinculada.';

create index planned_maintenances_open_idx on public.planned_maintenances (planned_date) where status = 'prevista';
create index planned_maintenances_vehicle_idx on public.planned_maintenances (vehicle_id, planned_date);

alter table public.maintenance_records
  add column planned_maintenance_id uuid references public.planned_maintenances (id) on delete restrict;
comment on column public.maintenance_records.planned_maintenance_id is 'Previsão atendida por esta manutenção.';
create unique index maintenance_records_planned_key on public.maintenance_records (planned_maintenance_id)
  where planned_maintenance_id is not null and payment_status <> 'cancelado';

create or replace function private.guard_planned_maintenance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active boolean;
begin
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_by := coalesce((select auth.uid()), old.updated_by);
    if new.vehicle_id <> old.vehicle_id then
      raise exception 'O veículo de uma manutenção prevista não muda; cancele e registre outra.' using errcode = 'P0001';
    end if;
    -- Realização e reabertura vêm só do vínculo com a manutenção (trigger abaixo).
    if new.status is distinct from old.status and 'realizada' in (new.status, old.status)
       and coalesce(current_setting('vetta.planned_sync', true), '') <> 'on' then
      raise exception 'A previsão é dada como realizada ao registrar a manutenção vinculada.' using errcode = 'P0001';
    end if;
    if old.status <> 'prevista' and coalesce(current_setting('vetta.planned_sync', true), '') <> 'on' then
      raise exception 'Manutenção prevista já realizada ou cancelada não pode ser alterada.' using errcode = 'P0001';
    end if;
  elsif new.status <> 'prevista' then
    raise exception 'Uma manutenção prevista começa como prevista.' using errcode = '22023';
  end if;

  if new.status = 'cancelada' then
    if (select auth.uid()) is not null and not private.has_role('admin', 'gerente') then
      raise exception 'Apenas administradores e gerentes cancelam manutenções previstas.' using errcode = '42501';
    end if;
    if new.cancel_reason is null or char_length(btrim(new.cancel_reason)) < 3 then
      raise exception 'Informe o motivo do cancelamento.' using errcode = '23514';
    end if;
    new.canceled_at := coalesce(new.canceled_at, now());
    return new;
  end if;
  new.cancel_reason := null;
  new.canceled_at := null;
  new.realized_at := case when new.status = 'realizada' then coalesce(new.realized_at, now()) end;

  if tg_op = 'INSERT' then
    if exists (select 1 from public.vehicles where id = new.vehicle_id and deleted_at is not null) then
      raise exception 'Veículo excluído.' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'INSERT' or new.category_id is distinct from old.category_id then
    select active into v_active from public.maintenance_categories where id = new.category_id;
    if not coalesce(v_active, false) then
      raise exception 'Categoria de manutenção inativa.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger planned_maintenances_guard before insert or update on public.planned_maintenances
  for each row execute function private.guard_planned_maintenance();
create trigger planned_maintenances_set_updated_at before update on public.planned_maintenances
  for each row execute function private.set_updated_at();
create trigger planned_maintenances_audit after insert or update on public.planned_maintenances
  for each row execute function private.audit_row_change();

-- A manutenção registrada com previsão vinculada realiza a previsão (mesmo veículo);
-- se a manutenção for cancelada, a previsão volta a ficar em aberto.
create or replace function private.sync_planned_maintenance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.planned_maintenances;
begin
  if tg_op = 'UPDATE' and new.planned_maintenance_id is distinct from old.planned_maintenance_id and old.planned_maintenance_id is not null then
    raise exception 'O vínculo com a manutenção prevista não muda depois do registro.' using errcode = 'P0001';
  end if;
  if new.planned_maintenance_id is null then
    return null;
  end if;
  select * into p from public.planned_maintenances where id = new.planned_maintenance_id for update;
  perform set_config('vetta.planned_sync', 'on', true);
  if new.payment_status = 'cancelado' then
    if p.status = 'realizada' then
      update public.planned_maintenances set status = 'prevista', realized_at = null where id = p.id;
    end if;
  elsif tg_op = 'INSERT' or new.planned_maintenance_id is distinct from old.planned_maintenance_id then
    if p.vehicle_id <> new.vehicle_id then
      raise exception 'A manutenção prevista é de outro veículo.' using errcode = '23514';
    end if;
    if p.status <> 'prevista' then
      raise exception 'Esta manutenção prevista já foi realizada ou cancelada.' using errcode = 'P0001';
    end if;
    update public.planned_maintenances set status = 'realizada' where id = p.id;
  end if;
  perform set_config('vetta.planned_sync', 'off', true);
  return null;
end;
$$;

create trigger maintenance_records_sync_planned
  after insert or update of planned_maintenance_id, payment_status on public.maintenance_records
  for each row execute function private.sync_planned_maintenance();

alter table public.planned_maintenances enable row level security;
create policy planned_maintenances_select_staff on public.planned_maintenances
  for select to authenticated using ((select private.is_staff()));
create policy planned_maintenances_insert_staff on public.planned_maintenances
  for insert to authenticated with check ((select private.is_staff()));
create policy planned_maintenances_update_staff on public.planned_maintenances
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
revoke all on public.planned_maintenances from anon;
revoke delete, truncate on public.planned_maintenances from authenticated;

-- -----------------------------------------------------------------------------
-- Alertas preventivos: última manutenção REALIZADA e próxima prevista (se houver).
-- -----------------------------------------------------------------------------
drop function public.maintenance_alerts(uuid);
create function public.maintenance_alerts(p_vehicle uuid default null)
returns table (
  vehicle_id uuid,
  category_id uuid,
  category_name text,
  interval_km integer,
  interval_months smallint,
  last_date date,
  last_km integer,
  next_date date,
  next_km integer,
  odometer_km integer,
  state text,
  planned_id uuid,
  planned_date date
)
language sql
stable
security invoker
set search_path = ''
as $$
  with cfg as (
    select coalesce((select expiry_alert_days from public.company_settings where id = 1), 30) as alert_days,
           private.today_br() as today
  ),
  base as (
    select v.id as vehicle_id, c.id as category_id, c.name as category_name, c.interval_km, c.interval_months,
           l.service_date as last_date, l.odometer_km as last_km, v.odometer_km,
           case when c.interval_months is not null and l.service_date is not null
                then (l.service_date + make_interval(months => c.interval_months))::date end as next_date,
           case when c.interval_km is not null and l.odometer_km is not null then l.odometer_km + c.interval_km end as next_km,
           pl.id as planned_id, pl.planned_date
      from public.vehicles v
      cross join public.maintenance_categories c
      left join lateral (
        select m.service_date, m.odometer_km
          from public.maintenance_records m
         where m.vehicle_id = v.id and m.category_id = c.id and m.payment_status <> 'cancelado'
         order by m.service_date desc, m.created_at desc
         limit 1
      ) l on true
      left join lateral (
        select p.id, p.planned_date
          from public.planned_maintenances p
         where p.vehicle_id = v.id and p.category_id = c.id and p.status = 'prevista'
         order by p.planned_date
         limit 1
      ) pl on true
     where v.deleted_at is null and v.status <> 'vendido'
       and c.active and c.kind = 'preventiva' and (c.interval_km is not null or c.interval_months is not null)
       and (p_vehicle is null or v.id = p_vehicle)
  )
  select b.vehicle_id, b.category_id, b.category_name, b.interval_km, b.interval_months, b.last_date, b.last_km,
         b.next_date, b.next_km, b.odometer_km,
         case
           when b.last_date is null then 'sem_registro'
           when (b.next_date is not null and b.next_date <= cfg.today) or (b.next_km is not null and b.next_km <= b.odometer_km) then 'vencida'
           when (b.next_date is not null and b.next_date <= cfg.today + cfg.alert_days)
             or (b.next_km is not null and b.next_km - b.odometer_km <= 1000) then 'proxima'
           else 'ok'
         end as state,
         b.planned_id, b.planned_date
    from base b cross join cfg
   order by b.vehicle_id, b.category_name;
$$;

-- -----------------------------------------------------------------------------
-- Previsão mensal de resultado. Cada mês é [início, fim] ∩ [p_from, p_to].
-- Receita, manutenção realizada e despesas vêm de public.finance_summary
-- (competência: parcelas pelo vencimento, despesas pela competência, inclusive os
-- lançamentos futuros das recorrências). Manutenções previstas entram pela data
-- prevista; as atrasadas (data já passada, ainda em aberto) entram no mês atual.
-- -----------------------------------------------------------------------------
create or replace function public.finance_forecast(p_from date, p_to date, p_vehicle uuid default null)
returns table (
  month date,
  revenue numeric,
  received numeric,
  receivable_open numeric,
  maintenance numeric,
  maintenance_planned numeric,
  expenses numeric,
  result numeric,
  result_projected numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_br();
begin
  perform private.require_finance();
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if p_to - p_from > 1100 then
    raise exception 'O período máximo da previsão é de 3 anos.' using errcode = '22023';
  end if;

  return query
  with months as (
    select gs::date as m_start,
           greatest(gs::date, p_from) as m_from,
           least((gs + interval '1 month' - interval '1 day')::date, p_to) as m_to
      from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month') gs
  ),
  s as (
    select m.m_start, m.m_from, m.m_to, public.finance_summary(m.m_from, m.m_to, p_vehicle, null, null) as j
      from months m
  ),
  f as (
    select s.m_start,
           (s.j #>> '{competence,revenue}')::numeric as revenue,
           (s.j #>> '{cash,received}')::numeric as received,
           (s.j #>> '{receivables,open}')::numeric as receivable_open,
           (s.j #>> '{competence,maintenance}')::numeric as maintenance,
           coalesce((select sum(p.estimated_amount) from public.planned_maintenances p
                      where p.status = 'prevista' and (p_vehicle is null or p.vehicle_id = p_vehicle)
                        and greatest(p.planned_date, v_today) between s.m_from and s.m_to), 0) as planned,
           (s.j #>> '{competence,expenses}')::numeric as expenses,
           (s.j #>> '{competence,result}')::numeric as result
      from s
  )
  select f.m_start, f.revenue, f.received, f.receivable_open, f.maintenance, f.planned, f.expenses, f.result,
         f.result - f.planned
    from f
   order by f.m_start;
end;
$$;

comment on function public.finance_forecast(date, date, uuid) is
  'Previsão mensal: receita contratada, manutenções realizadas e previstas, despesas (com recorrências) e resultado previsto.';

-- -----------------------------------------------------------------------------
-- Privilégios
-- -----------------------------------------------------------------------------
revoke all on function
  private.recurrence_date(date, public.expense_frequency, integer),
  private.expense_recurrence_fill(uuid),
  private.expense_recurrences_fill_all(),
  private.guard_planned_maintenance(),
  private.sync_planned_maintenance()
from public, anon, authenticated;

revoke all on function
  public.expense_recurrence_save(uuid, public.expense_category, uuid, text, numeric, public.expense_frequency, date, date, public.payment_method, text, text),
  public.expense_recurrence_end(uuid, date),
  public.maintenance_alerts(uuid),
  public.finance_forecast(date, date, uuid)
from public, anon;

grant execute on function
  public.expense_recurrence_save(uuid, public.expense_category, uuid, text, numeric, public.expense_frequency, date, date, public.payment_method, text, text),
  public.expense_recurrence_end(uuid, date),
  public.maintenance_alerts(uuid),
  public.finance_forecast(date, date, uuid)
to authenticated;
