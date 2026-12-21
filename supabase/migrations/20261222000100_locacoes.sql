-- =============================================================================
-- Vetta Locações — Fase 3: operação
-- Locações, disponibilidade, cronograma de cobranças (títulos a receber),
-- troca de veículo, renovação, aditamento, encerramento e histórico.
--
-- Regras centrais (todas garantidas aqui, não só na aplicação):
--  • um veículo tem no máximo uma locação em aberto;
--  • um motorista tem no máximo uma locação em aberto, salvo autorização do admin;
--  • ativar → veículo "locado"; encerrar/cancelar → veículo na situação escolhida;
--  • os títulos são gerados e recalculados pelo banco; nunca são excluídos;
--  • mudanças de situação e de condições após a ativação só pelas funções rental_*.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.rental_status as enum (
  'pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'ativa', 'suspensa', 'encerrada', 'cancelada'
);
create type public.billing_period as enum ('semanal', 'mensal');
create type public.payment_method as enum ('pix', 'boleto', 'transferencia', 'dinheiro', 'cartao', 'outro');
create type public.receivable_kind as enum ('aluguel', 'km_excedente');
create type public.receivable_status as enum ('em_aberto', 'parcialmente_pago', 'pago', 'cancelado');
create type public.rental_event_kind as enum (
  'criada', 'ativada', 'suspensa', 'retomada', 'encerrada', 'cancelada', 'renovada', 'aditada', 'troca_veiculo'
);

-- Situações em que a locação "ocupa" o veículo e o motorista.
create or replace function private.rental_is_open(s public.rental_status)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$ select s in ('pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'ativa', 'suspensa') $$;

create or replace function private.billing_step(p public.billing_period)
returns interval
language sql
immutable
parallel safe
set search_path = ''
as $$ select case p when 'semanal' then interval '7 days' else interval '1 month' end $$;

-- -----------------------------------------------------------------------------
-- Locações
-- -----------------------------------------------------------------------------
create table public.rentals (
  id                  uuid primary key default gen_random_uuid(),
  number              integer generated always as identity unique,
  driver_id           uuid not null references public.drivers (id) on delete restrict,
  vehicle_id          uuid not null references public.vehicles (id) on delete restrict,
  status              public.rental_status not null default 'pre_cadastro',
  start_date          date not null,
  expected_end_date   date not null,
  actual_end_date     date,
  billing_period      public.billing_period not null,
  rent_amount         numeric(14, 2) not null check (rent_amount > 0 and rent_amount <= 1000000),
  fee_amount          numeric(14, 2) not null default 0 check (fee_amount >= 0),
  fee_description     text check (fee_description is null or char_length(fee_description) <= 200),
  discount_amount     numeric(14, 2) not null default 0 check (discount_amount >= 0),
  first_due_date      date not null,
  -- Início do ciclo de cobrança vigente (primeiro vencimento; muda no aditamento).
  billing_anchor_date date not null default current_date, -- definido pelos triggers/funções
  deposit_amount      numeric(14, 2) not null default 0 check (deposit_amount >= 0),
  payment_method      public.payment_method,
  km_limit            integer check (km_limit is null or km_limit between 100 and 100000),
  excess_km_fee       numeric(10, 2) check (excess_km_fee is null or excess_km_fee between 0 and 1000),
  maintenance_policy  text check (maintenance_policy is null or char_length(maintenance_policy) <= 2000),
  fuel_policy         text check (fuel_policy is null or char_length(fuel_policy) <= 2000),
  insurance_terms     text check (insurance_terms is null or char_length(insurance_terms) <= 2000),
  notes               text check (notes is null or char_length(notes) <= 4000),
  allow_concurrent    boolean not null default false,
  status_reason       text check (status_reason is null or char_length(status_reason) <= 500),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by          uuid references public.profiles (id) on delete set null,
  constraint rentals_period_check check (expected_end_date > start_date and expected_end_date <= start_date + interval '5 years'),
  constraint rentals_discount_check check (discount_amount <= rent_amount + fee_amount),
  constraint rentals_km_check check ((km_limit is null) = (excess_km_fee is null)),
  constraint rentals_end_check check (actual_end_date is null or actual_end_date >= start_date)
);

comment on table public.rentals is 'Locação: entidade central da operação, do financeiro e dos contratos.';
comment on column public.rentals.first_due_date is
  'Primeiro vencimento = início do primeiro período completo. Dias antes dele viram período proporcional cobrado no início.';
comment on column public.rentals.km_limit is 'Franquia de quilometragem por período de cobrança (semana ou mês).';

create unique index rentals_vehicle_open_key on public.rentals (vehicle_id)
  where status in ('pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'ativa', 'suspensa');
create unique index rentals_driver_open_key on public.rentals (driver_id)
  where status in ('pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura', 'ativa', 'suspensa') and not allow_concurrent;
create index rentals_driver_idx on public.rentals (driver_id, start_date desc);
create index rentals_vehicle_idx on public.rentals (vehicle_id, start_date desc);
create index rentals_status_idx on public.rentals (status, expected_end_date);

-- Períodos de uso de cada veículo na locação (troca de veículo abre um novo).
create table public.rental_vehicles (
  id             uuid primary key default gen_random_uuid(),
  rental_id      uuid not null references public.rentals (id) on delete restrict,
  vehicle_id     uuid not null references public.vehicles (id) on delete restrict,
  start_date     date not null,
  end_date       date,
  odometer_start integer not null check (odometer_start >= 0),
  odometer_end   integer,
  notes          text check (notes is null or char_length(notes) <= 1000),
  created_at     timestamptz not null default now(),
  constraint rental_vehicles_dates_check check (end_date is null or end_date >= start_date),
  constraint rental_vehicles_km_check check (odometer_end is null or odometer_end >= odometer_start)
);
create unique index rental_vehicles_current_key on public.rental_vehicles (rental_id) where end_date is null;
create index rental_vehicles_vehicle_idx on public.rental_vehicles (vehicle_id, start_date desc);

-- Linha do tempo legível da locação.
create table public.rental_events (
  id          uuid primary key default gen_random_uuid(),
  rental_id   uuid not null references public.rentals (id) on delete restrict,
  kind        public.rental_event_kind not null,
  description text not null,
  data        jsonb,
  actor_id    uuid references public.profiles (id) on delete set null default auth.uid(),
  occurred_at timestamptz not null default now()
);
create index rental_events_rental_idx on public.rental_events (rental_id, occurred_at desc);

-- Títulos a receber (cada parcela da locação e cobranças como km excedente).
-- Valores proporcionais = base × dias / dias do período (colunas geradas).
create table public.receivables (
  id                 uuid primary key default gen_random_uuid(),
  rental_id          uuid not null references public.rentals (id) on delete restrict,
  driver_id          uuid not null references public.drivers (id) on delete restrict,
  vehicle_id         uuid not null references public.vehicles (id) on delete restrict,
  kind               public.receivable_kind not null default 'aluguel',
  installment_number integer not null check (installment_number > 0),
  description        text check (description is null or char_length(description) <= 300),
  period_start       date,
  period_end         date,
  days               integer not null check (days > 0),
  period_days        integer not null check (period_days > 0),
  due_date           date not null,
  base_amount        numeric(14, 2) not null check (base_amount >= 0),
  base_fee           numeric(14, 2) not null default 0 check (base_fee >= 0),
  base_discount      numeric(14, 2) not null default 0 check (base_discount >= 0),
  principal_amount   numeric(14, 2) generated always as (round(base_amount * days / period_days, 2)) stored,
  fee_amount         numeric(14, 2) generated always as (round(base_fee * days / period_days, 2)) stored,
  discount_amount    numeric(14, 2) generated always as (round(base_discount * days / period_days, 2)) stored,
  -- Fase 4 (recebimentos): juros/multa, descontos concedidos e valor pago.
  surcharge_amount   numeric(14, 2) not null default 0 check (surcharge_amount >= 0),
  extra_discount     numeric(14, 2) not null default 0 check (extra_discount >= 0),
  original_amount    numeric(14, 2) generated always as (
                       round(base_amount * days / period_days, 2) + round(base_fee * days / period_days, 2)
                       - round(base_discount * days / period_days, 2)
                     ) stored,
  amount_paid        numeric(14, 2) not null default 0 check (amount_paid >= 0),
  status             public.receivable_status not null default 'em_aberto',
  canceled_reason    text check (canceled_reason is null or char_length(canceled_reason) <= 300),
  canceled_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint receivables_period_check check (period_end is null or period_end >= period_start),
  constraint receivables_days_period_check check (days <= period_days),
  constraint receivables_number_key unique (rental_id, kind, installment_number)
);

comment on table public.receivables is
  'Títulos a receber. Nunca excluídos: cancelamento e recálculo ficam registrados. Situação "vencido" é derivada (em aberto e vencimento < hoje).';

create index receivables_rental_idx on public.receivables (rental_id, kind, installment_number);
create index receivables_due_idx on public.receivables (status, due_date);
create index receivables_driver_idx on public.receivables (driver_id, due_date);
create index receivables_vehicle_idx on public.receivables (vehicle_id, due_date);

-- -----------------------------------------------------------------------------
-- Cronograma de cobrança (função pura, usada na prévia e na geração)
-- -----------------------------------------------------------------------------
create or replace function private.rental_schedule(
  p_start date,
  p_end date,
  p_first_due date,
  p_period public.billing_period
)
returns table (seq integer, period_start date, period_end date, due_date date, days integer, period_days integer)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_step interval := private.billing_step(p_period);
  v_i integer := 0;
  v_cur date;
  v_next date;
  v_seq integer := 0;
begin
  if p_end < p_start or p_first_due < p_start then
    return;
  end if;

  -- Período inicial proporcional (do início até a véspera do primeiro vencimento).
  if p_first_due > p_start then
    v_seq := v_seq + 1;
    seq := v_seq;
    period_start := p_start;
    period_end := least(p_first_due - 1, p_end);
    due_date := p_start;
    days := period_end - period_start + 1;
    period_days := p_first_due - (p_first_due - v_step)::date;
    return next;
  end if;

  -- Períodos completos ancorados no primeiro vencimento (sem deriva de fim de mês).
  loop
    v_cur := (p_first_due + v_step * v_i)::date;
    exit when v_cur > p_end;
    v_next := (p_first_due + v_step * (v_i + 1))::date;
    v_seq := v_seq + 1;
    seq := v_seq;
    period_start := v_cur;
    period_end := least(v_next - 1, p_end);
    due_date := v_cur;
    days := period_end - period_start + 1;
    period_days := v_next - v_cur;
    return next;
    v_i := v_i + 1;
  end loop;
end;
$$;

-- Prévia para a tela (mesmo cálculo da geração oficial).
create or replace function public.rental_schedule_preview(
  p_start date,
  p_end date,
  p_first_due date,
  p_period public.billing_period,
  p_rent numeric,
  p_fee numeric default 0,
  p_discount numeric default 0
)
returns table (
  seq integer, period_start date, period_end date, due_date date, days integer, period_days integer,
  principal_amount numeric, fee_amount numeric, discount_amount numeric, total_amount numeric
)
language plpgsql
stable
set search_path = ''
as $$
begin
  if not private.is_staff() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_end - p_start > 1900 then
    raise exception 'Prazo máximo de 5 anos.' using errcode = '22023';
  end if;
  if p_first_due < p_start or p_first_due >= p_start + private.billing_step(p_period) then
    raise exception 'O primeiro vencimento deve cair no primeiro período (de % a %).',
      to_char(p_start, 'DD/MM/YYYY'), to_char((p_start + private.billing_step(p_period))::date - 1, 'DD/MM/YYYY')
      using errcode = '22023';
  end if;
  return query
  select s.seq, s.period_start, s.period_end, s.due_date, s.days, s.period_days,
         round(p_rent * s.days / s.period_days, 2),
         round(coalesce(p_fee, 0) * s.days / s.period_days, 2),
         round(coalesce(p_discount, 0) * s.days / s.period_days, 2),
         round(p_rent * s.days / s.period_days, 2) + round(coalesce(p_fee, 0) * s.days / s.period_days, 2)
           - round(coalesce(p_discount, 0) * s.days / s.period_days, 2)
    from private.rental_schedule(p_start, p_end, p_first_due, p_period) s;
end;
$$;

-- Gera os títulos de aluguel com início >= p_from, a partir de um ciclo (início/1º vencimento).
create or replace function private.generate_rent_receivables(
  p_rental_id uuid,
  p_cycle_start date,
  p_cycle_first_due date,
  p_from date
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals;
  v_next_number integer;
  v_count integer;
begin
  select * into r from public.rentals where id = p_rental_id;

  select coalesce(max(installment_number), 0) into v_next_number
    from public.receivables where rental_id = p_rental_id and kind = 'aluguel';

  insert into public.receivables (
    rental_id, driver_id, vehicle_id, kind, installment_number, period_start, period_end, days, period_days,
    due_date, base_amount, base_fee, base_discount
  )
  select r.id, r.driver_id, r.vehicle_id, 'aluguel',
         v_next_number + row_number() over (order by s.period_start),
         s.period_start, s.period_end, s.days, s.period_days, s.due_date,
         r.rent_amount, r.fee_amount, r.discount_amount
    from private.rental_schedule(p_cycle_start, r.expected_end_date, p_cycle_first_due, r.billing_period) s
   where s.period_start >= p_from;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Triggers da locação
-- -----------------------------------------------------------------------------
create or replace function private.rental_op_on() returns void
language sql set search_path = '' as $$ select set_config('vetta.rental_operation', 'on', true) $$;
create or replace function private.rental_op_off() returns void
language sql set search_path = '' as $$ select set_config('vetta.rental_operation', 'off', true) $$;

create or replace function private.guard_rental()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op boolean := coalesce(current_setting('vetta.rental_operation', true), '') = 'on';
  v_driver public.drivers;
  v_vehicle public.vehicles;
begin
  if tg_op = 'INSERT' then
    if not v_op and new.status <> 'pre_cadastro' then
      raise exception 'Toda locação começa como pré-cadastro.' using errcode = 'P0001';
    end if;
    new.billing_anchor_date := new.first_due_date;
    new.actual_end_date := null;
  else
    new.updated_at := now();
    new.updated_by := coalesce((select auth.uid()), old.updated_by);
    new.created_at := old.created_at;
    new.created_by := old.created_by;

    if not v_op then
      if new.status is distinct from old.status then
        raise exception 'Use as ações da locação para mudar a situação.' using errcode = 'P0001';
      end if;
      if old.status in ('encerrada', 'cancelada') then
        raise exception 'Locação encerrada ou cancelada não pode ser alterada.' using errcode = 'P0001';
      end if;
      if old.status in ('ativa', 'suspensa') and (
           new.driver_id, new.vehicle_id, new.start_date, new.expected_end_date, new.actual_end_date,
           new.billing_period, new.rent_amount, new.fee_amount, new.discount_amount, new.first_due_date,
           new.billing_anchor_date, new.deposit_amount, new.km_limit, new.excess_km_fee, new.allow_concurrent
         ) is distinct from (
           old.driver_id, old.vehicle_id, old.start_date, old.expected_end_date, old.actual_end_date,
           old.billing_period, old.rent_amount, old.fee_amount, old.discount_amount, old.first_due_date,
           old.billing_anchor_date, old.deposit_amount, old.km_limit, old.excess_km_fee, old.allow_concurrent
         ) then
        raise exception 'Após a ativação, valores, datas e veículo mudam por renovação, aditamento ou troca de veículo.'
          using errcode = 'P0001';
      end if;
      if old.status not in ('ativa', 'suspensa') then
        new.billing_anchor_date := new.first_due_date;
      end if;
    end if;
  end if;

  -- Primeiro vencimento dentro do primeiro período (só no cadastro / antes de começar;
  -- depois, o aditamento pode mudar a periodicidade).
  if tg_op = 'INSERT' or (not v_op and old.status not in ('ativa', 'suspensa')) then
    if new.first_due_date < new.start_date
       or new.first_due_date >= new.start_date + private.billing_step(new.billing_period) then
      raise exception 'O primeiro vencimento deve cair no primeiro período (de % a %).',
        to_char(new.start_date, 'DD/MM/YYYY'),
        to_char((new.start_date + private.billing_step(new.billing_period))::date - 1, 'DD/MM/YYYY')
        using errcode = '23514';
    end if;
  end if;

  if new.allow_concurrent and (tg_op = 'INSERT' or not old.allow_concurrent)
     and (select auth.uid()) is not null and not private.has_role('admin') then
    raise exception 'Somente o administrador autoriza locações simultâneas para o mesmo motorista.' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' or new.driver_id is distinct from old.driver_id then
    select * into v_driver from public.drivers where id = new.driver_id;
    if v_driver.deleted_at is not null then
      raise exception 'Motorista excluído.' using errcode = 'P0001';
    end if;
    if v_driver.status in ('bloqueado', 'inativo') then
      raise exception 'Motorista % não pode receber locação.', case v_driver.status when 'bloqueado' then 'bloqueado' else 'inativo' end
        using errcode = 'P0001';
    end if;
  end if;

  if tg_op = 'INSERT' or new.vehicle_id is distinct from old.vehicle_id then
    select * into v_vehicle from public.vehicles where id = new.vehicle_id;
    if v_vehicle.deleted_at is not null or v_vehicle.status = 'vendido' then
      raise exception 'Veículo excluído ou vendido.' using errcode = 'P0001';
    end if;
    if new.status not in ('ativa', 'suspensa', 'encerrada', 'cancelada') and v_vehicle.status <> 'disponivel' then
      raise exception 'Veículo indisponível para locação (situação atual: %).', v_vehicle.status using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create trigger rentals_guard
  before insert or update on public.rentals
  for each row execute function private.guard_rental();

create trigger rentals_audit
  after insert or update on public.rentals
  for each row execute function private.audit_row_change();

create or replace function private.rental_created_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.rental_events (rental_id, kind, description)
  values (new.id, 'criada', 'Locação cadastrada (pré-cadastro).');
  return null;
end;
$$;

create trigger rentals_created_event
  after insert on public.rentals
  for each row execute function private.rental_created_event();

create trigger receivables_set_updated_at
  before update on public.receivables
  for each row execute function private.set_updated_at();

create trigger receivables_audit
  after insert or update on public.receivables
  for each row execute function private.audit_row_change();

create trigger rental_vehicles_audit
  after insert or update on public.rental_vehicles
  for each row execute function private.audit_row_change();

-- Mensagens de violação dos índices únicos de disponibilidade ficam a cargo da aplicação
-- (rentals_vehicle_open_key / rentals_driver_open_key).

-- Impede excluir motorista ou veículo com locação em aberto.
create or replace function private.guard_open_rental_on_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.deleted_at is not null and old.deleted_at is null and exists (
       select 1 from public.rentals r
        where private.rental_is_open(r.status)
          and (case tg_table_name when 'drivers' then r.driver_id else r.vehicle_id end) = new.id
     ) then
    raise exception 'Há uma locação em aberto. Encerre ou cancele a locação antes de excluir.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger drivers_guard_open_rental
  before update of deleted_at on public.drivers
  for each row execute function private.guard_open_rental_on_delete();
create trigger vehicles_guard_open_rental
  before update of deleted_at on public.vehicles
  for each row execute function private.guard_open_rental_on_delete();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.rentals enable row level security;
alter table public.rental_vehicles enable row level security;
alter table public.rental_events enable row level security;
alter table public.receivables enable row level security;

create policy rentals_select_staff on public.rentals
  for select to authenticated using ((select private.is_staff()));
create policy rentals_insert_staff on public.rentals
  for insert to authenticated with check ((select private.is_staff()));
create policy rentals_update_staff on public.rentals
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
-- Sem DELETE: locações e títulos nunca são excluídos.

create policy rental_vehicles_select_staff on public.rental_vehicles
  for select to authenticated using ((select private.is_staff()));
create policy rental_events_select_staff on public.rental_events
  for select to authenticated using ((select private.is_staff()));
create policy receivables_select_staff on public.receivables
  for select to authenticated using ((select private.is_staff()));
-- rental_vehicles, rental_events e receivables: escrita apenas pelas funções rental_* (security definer).

revoke insert, update, delete on public.rental_vehicles, public.rental_events, public.receivables from authenticated, anon;
revoke all on public.rentals, public.rental_vehicles, public.rental_events, public.receivables from anon;
revoke delete on public.rentals from authenticated;

-- Usadas em constraints e na prévia (executadas com o papel de quem chama).
grant execute on function private.billing_step(public.billing_period) to authenticated, service_role;
grant execute on function private.rental_is_open(public.rental_status) to authenticated, service_role;
grant execute on function private.rental_schedule(date, date, date, public.billing_period) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Operações (RPC). Todas: security definer, conferem o papel, travam a locação.
-- -----------------------------------------------------------------------------
create or replace function private.lock_rental(p_id uuid)
returns public.rentals
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals;
begin
  if not private.is_staff() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  select * into r from public.rentals where id = p_id for update;
  if not found then
    raise exception 'Locação não encontrada.' using errcode = 'P0002';
  end if;
  return r;
end;
$$;

create or replace function private.set_vehicle_status(p_vehicle uuid, p_status public.vehicle_status, p_odometer integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.rental_op_on();
  update public.vehicles
     set status = p_status,
         odometer_km = greatest(odometer_km, coalesce(p_odometer, odometer_km))
   where id = p_vehicle;
end;
$$;

-- Inteiro com separador de milhar brasileiro (38.500), para textos do histórico.
create or replace function private.fmt_int(p_value bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(to_char(p_value, 'FM999,999,999,990'), ',', '.');
$$;

create or replace function private.log_rental_event(p_rental uuid, p_kind public.rental_event_kind, p_description text, p_data jsonb default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.rental_events (rental_id, kind, description, data) values (p_rental, p_kind, p_description, p_data);
$$;

-- Ativação: confere motorista, CNH e veículo; registra km de entrega; gera os títulos.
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
  if r.status not in ('pre_cadastro', 'aguardando_contrato', 'aguardando_assinatura') then
    raise exception 'Só é possível ativar uma locação ainda não iniciada.' using errcode = 'P0001';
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

create or replace function public.rental_suspend(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_id);
begin
  if r.status <> 'ativa' then
    raise exception 'Só uma locação ativa pode ser suspensa.' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'Informe o motivo da suspensão.' using errcode = '22023';
  end if;
  perform private.rental_op_on();
  update public.rentals set status = 'suspensa', status_reason = left(btrim(p_reason), 500) where id = r.id;
  perform private.log_rental_event(r.id, 'suspensa', 'Locação suspensa: ' || left(btrim(p_reason), 500));
  perform private.rental_op_off();
end;
$$;

create or replace function public.rental_resume(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_id);
begin
  if r.status <> 'suspensa' then
    raise exception 'Só uma locação suspensa pode ser retomada.' using errcode = 'P0001';
  end if;
  perform private.rental_op_on();
  update public.rentals set status = 'ativa', status_reason = null where id = r.id;
  perform private.log_rental_event(r.id, 'retomada', 'Locação retomada.');
  perform private.rental_op_off();
end;
$$;

-- Renovação: amplia o término previsto e gera as parcelas do novo período.
create or replace function private.extend_rental(r public.rentals, p_new_end date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last public.receivables;
  v_from date;
begin
  select * into v_last from public.receivables
   where rental_id = r.id and kind = 'aluguel' and status <> 'cancelado'
   order by period_start desc limit 1;

  v_from := r.expected_end_date + 1;
  -- Última parcela proporcional (cortada no término antigo): é refeita com o período completo.
  if found and v_last.period_end = r.expected_end_date and v_last.days < v_last.period_days then
    if v_last.amount_paid > 0 or v_last.status <> 'em_aberto' then
      raise exception 'A última parcela já tem pagamento registrado; ajuste-a no financeiro antes de renovar.' using errcode = 'P0001';
    end if;
    update public.receivables
       set status = 'cancelado', canceled_at = now(), canceled_reason = 'Refeita na renovação (período completo).'
     where id = v_last.id;
    v_from := v_last.period_start;
  end if;

  update public.rentals set expected_end_date = p_new_end where id = r.id;
  return private.generate_rent_receivables(r.id, r.billing_anchor_date, r.billing_anchor_date, v_from);
end;
$$;

create or replace function public.rental_renew(p_id uuid, p_new_end date, p_notes text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_id);
  v_count integer;
begin
  if not private.has_role('admin', 'gerente') then
    raise exception 'Somente administradores e gerentes renovam locações.' using errcode = '42501';
  end if;
  if r.status not in ('ativa', 'suspensa') then
    raise exception 'Só locações ativas ou suspensas podem ser renovadas.' using errcode = 'P0001';
  end if;
  if p_new_end is null or p_new_end <= r.expected_end_date then
    raise exception 'O novo término deve ser posterior a %.', to_char(r.expected_end_date, 'DD/MM/YYYY') using errcode = '22023';
  end if;
  if p_new_end > r.start_date + interval '5 years' then
    raise exception 'Prazo máximo de 5 anos desde o início.' using errcode = '22023';
  end if;

  perform private.rental_op_on();
  v_count := private.extend_rental(r, p_new_end);
  perform private.log_rental_event(r.id, 'renovada',
    format('Renovada até %s. %s parcela(s) gerada(s).%s', to_char(p_new_end, 'DD/MM/YYYY'), v_count,
           coalesce(' ' || nullif(btrim(p_notes), ''), '')),
    jsonb_build_object('from', r.expected_end_date, 'to', p_new_end, 'installments', v_count));
  perform private.rental_op_off();
  return v_count;
end;
$$;

-- Aditamento: novas condições a partir do início de um período ainda não pago.
create or replace function public.rental_amend(
  p_id uuid,
  p_effective date,
  p_period public.billing_period,
  p_rent numeric,
  p_fee numeric,
  p_discount numeric,
  p_notes text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_id);
  v_canceled integer;
  v_count integer;
begin
  if not private.has_role('admin', 'gerente') then
    raise exception 'Somente administradores e gerentes fazem aditamentos.' using errcode = '42501';
  end if;
  if r.status not in ('ativa', 'suspensa') then
    raise exception 'Só locações ativas ou suspensas recebem aditamento.' using errcode = 'P0001';
  end if;
  if nullif(btrim(p_notes), '') is null then
    raise exception 'Descreva o aditamento.' using errcode = '22023';
  end if;
  if not exists (
       select 1 from public.receivables
        where rental_id = r.id and kind = 'aluguel' and status = 'em_aberto' and amount_paid = 0
          and period_start = p_effective
     ) then
    raise exception 'O aditamento deve começar no início de uma parcela em aberto e sem pagamento.' using errcode = '22023';
  end if;
  if exists (
       select 1 from public.receivables
        where rental_id = r.id and kind = 'aluguel' and status <> 'cancelado'
          and period_start >= p_effective and (amount_paid > 0 or status <> 'em_aberto')
     ) then
    raise exception 'Há parcelas posteriores com pagamento; ajuste-as no financeiro antes do aditamento.' using errcode = 'P0001';
  end if;
  if p_rent is null or p_rent <= 0 or coalesce(p_fee, 0) < 0 or coalesce(p_discount, 0) < 0
     or coalesce(p_discount, 0) > p_rent + coalesce(p_fee, 0) then
    raise exception 'Valores inválidos.' using errcode = '22023';
  end if;

  perform private.rental_op_on();
  update public.receivables
     set status = 'cancelado', canceled_at = now(), canceled_reason = 'Substituída por aditamento.'
   where rental_id = r.id and kind = 'aluguel' and status = 'em_aberto' and period_start >= p_effective;
  get diagnostics v_canceled = row_count;

  update public.rentals
     set billing_period = p_period, rent_amount = p_rent, fee_amount = coalesce(p_fee, 0),
         discount_amount = coalesce(p_discount, 0), billing_anchor_date = p_effective
   where id = r.id;
  v_count := private.generate_rent_receivables(r.id, p_effective, p_effective, p_effective);

  perform private.log_rental_event(r.id, 'aditada',
    format('Aditamento a partir de %s: %s; %s parcela(s) substituída(s) por %s.', to_char(p_effective, 'DD/MM/YYYY'),
           btrim(p_notes), v_canceled, v_count),
    jsonb_build_object(
      'effective', p_effective,
      'before', jsonb_build_object('billing_period', r.billing_period, 'rent_amount', r.rent_amount,
                                   'fee_amount', r.fee_amount, 'discount_amount', r.discount_amount),
      'after', jsonb_build_object('billing_period', p_period, 'rent_amount', p_rent,
                                  'fee_amount', coalesce(p_fee, 0), 'discount_amount', coalesce(p_discount, 0))));
  perform private.rental_op_off();
  return v_count;
end;
$$;

-- Troca de veículo: encerra o período do veículo atual e abre o do novo.
create or replace function public.rental_change_vehicle(
  p_id uuid,
  p_new_vehicle uuid,
  p_date date,
  p_odometer_old_end integer,
  p_odometer_new_start integer,
  p_old_vehicle_status public.vehicle_status,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_id);
  seg public.rental_vehicles;
  nv public.vehicles;
  ov public.vehicles;
begin
  if r.status not in ('ativa', 'suspensa') then
    raise exception 'Só locações ativas ou suspensas permitem troca de veículo.' using errcode = 'P0001';
  end if;
  if p_new_vehicle = r.vehicle_id then
    raise exception 'Escolha um veículo diferente do atual.' using errcode = '22023';
  end if;
  if p_old_vehicle_status not in ('disponivel', 'em_manutencao', 'indisponivel') then
    raise exception 'Situação inválida para o veículo devolvido.' using errcode = '22023';
  end if;
  select * into seg from public.rental_vehicles where rental_id = r.id and end_date is null for update;
  if p_date is null or p_date < seg.start_date or p_date > private.today_br() then
    raise exception 'A data da troca deve estar entre % e hoje.', to_char(seg.start_date, 'DD/MM/YYYY') using errcode = '22023';
  end if;
  if p_odometer_old_end is null or p_odometer_old_end < seg.odometer_start then
    raise exception 'A km de devolução não pode ser menor que a de entrega (% km).', seg.odometer_start using errcode = '22023';
  end if;
  select * into nv from public.vehicles where id = p_new_vehicle for update;
  if not found or nv.deleted_at is not null or nv.status <> 'disponivel' then
    raise exception 'O novo veículo não está disponível.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.rentals where vehicle_id = p_new_vehicle and private.rental_is_open(status)) then
    raise exception 'O novo veículo já está reservado em outra locação.' using errcode = 'P0001';
  end if;
  if p_odometer_new_start is null or p_odometer_new_start < nv.odometer_km then
    raise exception 'A km de entrega do novo veículo não pode ser menor que a cadastrada (% km).', nv.odometer_km using errcode = '22023';
  end if;
  select * into ov from public.vehicles where id = r.vehicle_id;

  perform private.rental_op_on();
  update public.rental_vehicles set end_date = p_date, odometer_end = p_odometer_old_end, notes = nullif(btrim(p_notes), '')
   where id = seg.id;
  insert into public.rental_vehicles (rental_id, vehicle_id, start_date, odometer_start)
  values (r.id, p_new_vehicle, p_date, p_odometer_new_start);
  update public.rentals set vehicle_id = p_new_vehicle where id = r.id;
  perform private.set_vehicle_status(r.vehicle_id, p_old_vehicle_status, p_odometer_old_end);
  perform private.set_vehicle_status(p_new_vehicle, 'locado', p_odometer_new_start);
  -- Parcelas futuras em aberto passam a apontar para o veículo em uso.
  update public.receivables set vehicle_id = p_new_vehicle
   where rental_id = r.id and status = 'em_aberto' and period_start >= p_date;
  perform private.log_rental_event(r.id, 'troca_veiculo',
    format('Troca de veículo em %s: %s → %s.%s', to_char(p_date, 'DD/MM/YYYY'), ov.plate, nv.plate,
           coalesce(' ' || nullif(btrim(p_notes), ''), '')),
    jsonb_build_object('from_vehicle', r.vehicle_id, 'to_vehicle', p_new_vehicle, 'date', p_date,
                       'odometer_old_end', p_odometer_old_end, 'odometer_new_start', p_odometer_new_start,
                       'old_vehicle_status', p_old_vehicle_status));
  perform private.rental_op_off();
end;
$$;

-- Cálculo do encerramento (usado na prévia e no encerramento).
create or replace function private.rental_close_calc(r public.rentals, p_end date, p_odometer_end integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  seg public.rental_vehicles;
  v_km_driven integer;
  v_periods numeric;
  v_allowed integer;
  v_excess integer := 0;
  v_excess_amount numeric := 0;
  v_to_cancel integer;
  v_cancel_amount numeric;
  v_partial public.receivables;
  v_partial_new numeric;
begin
  select * into seg from public.rental_vehicles where rental_id = r.id and end_date is null;

  select coalesce(sum(odometer_end - odometer_start), 0) into v_km_driven
    from public.rental_vehicles where rental_id = r.id and end_date is not null;
  if p_odometer_end is not null then
    v_km_driven := v_km_driven + (p_odometer_end - seg.odometer_start);
  end if;

  -- Períodos cobrados até o encerramento (frações incluídas), para a franquia de km.
  select coalesce(sum((least(period_end, p_end) - period_start + 1)::numeric / period_days), 0)
    into v_periods
    from public.receivables
   where rental_id = r.id and kind = 'aluguel' and status <> 'cancelado' and period_start <= p_end;

  if r.km_limit is not null and p_odometer_end is not null then
    v_allowed := floor(r.km_limit * v_periods);
    v_excess := greatest(0, v_km_driven - v_allowed);
    v_excess_amount := round(v_excess * r.excess_km_fee, 2);
  end if;

  select count(*), coalesce(sum(original_amount), 0) into v_to_cancel, v_cancel_amount
    from public.receivables
   where rental_id = r.id and kind = 'aluguel' and status = 'em_aberto' and period_start > p_end;

  select * into v_partial from public.receivables
   where rental_id = r.id and kind = 'aluguel' and status <> 'cancelado'
     and period_start <= p_end and period_end > p_end
   limit 1;
  if found then
    v_partial_new := round(v_partial.base_amount * (p_end - v_partial.period_start + 1) / v_partial.period_days, 2)
                   + round(v_partial.base_fee * (p_end - v_partial.period_start + 1) / v_partial.period_days, 2)
                   - round(v_partial.base_discount * (p_end - v_partial.period_start + 1) / v_partial.period_days, 2);
  end if;

  return jsonb_build_object(
    'end_date', p_end,
    'km_driven', v_km_driven,
    'km_allowed', v_allowed,
    'km_excess', v_excess,
    'excess_amount', v_excess_amount,
    'canceled_count', v_to_cancel,
    'canceled_amount', v_cancel_amount,
    'partial_installment', case when v_partial.id is null then null else v_partial.installment_number end,
    'partial_paid', coalesce(v_partial.amount_paid, 0) > 0 or coalesce(v_partial.status::text, 'em_aberto') <> 'em_aberto',
    'partial_old_amount', v_partial.original_amount,
    'partial_new_amount', v_partial_new,
    'extends', p_end > r.expected_end_date
  );
end;
$$;

create or replace function public.rental_close_preview(p_id uuid, p_end date, p_odometer_end integer default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.rentals;
begin
  if not private.is_staff() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  select * into r from public.rentals where id = p_id;
  if not found then
    raise exception 'Locação não encontrada.' using errcode = 'P0002';
  end if;
  if r.status not in ('ativa', 'suspensa') then
    raise exception 'Só locações ativas ou suspensas podem ser encerradas.' using errcode = 'P0001';
  end if;
  return private.rental_close_calc(r, p_end, p_odometer_end);
end;
$$;

create or replace function public.rental_close(
  p_id uuid,
  p_end date,
  p_odometer_end integer,
  p_vehicle_status public.vehicle_status,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_id);
  seg public.rental_vehicles;
  calc jsonb;
  v_partial public.receivables;
begin
  if r.status not in ('ativa', 'suspensa') then
    raise exception 'Só locações ativas ou suspensas podem ser encerradas.' using errcode = 'P0001';
  end if;
  if p_vehicle_status not in ('disponivel', 'em_manutencao', 'indisponivel') then
    raise exception 'Situação inválida para o veículo devolvido.' using errcode = '22023';
  end if;
  select * into seg from public.rental_vehicles where rental_id = r.id and end_date is null for update;
  if p_end is null or p_end < seg.start_date or p_end > private.today_br() then
    raise exception 'A data de encerramento deve estar entre % e hoje.', to_char(seg.start_date, 'DD/MM/YYYY') using errcode = '22023';
  end if;
  if p_odometer_end is null or p_odometer_end < seg.odometer_start then
    raise exception 'A km de devolução não pode ser menor que a de entrega (% km).', seg.odometer_start using errcode = '22023';
  end if;

  perform private.rental_op_on();

  -- Devolução depois do término previsto: cobra os dias excedentes.
  if p_end > r.expected_end_date then
    perform private.extend_rental(r, p_end);
    select * into r from public.rentals where id = r.id;
  end if;

  calc := private.rental_close_calc(r, p_end, p_odometer_end);

  update public.receivables
     set status = 'cancelado', canceled_at = now(), canceled_reason = 'Período após o encerramento da locação.'
   where rental_id = r.id and kind = 'aluguel' and status = 'em_aberto' and period_start > p_end;

  select * into v_partial from public.receivables
   where rental_id = r.id and kind = 'aluguel' and status = 'em_aberto' and amount_paid = 0
     and period_start <= p_end and period_end > p_end;
  if found then
    update public.receivables set period_end = p_end, days = p_end - period_start + 1 where id = v_partial.id;
  end if;

  if (calc ->> 'excess_amount')::numeric > 0 then
    insert into public.receivables (
      rental_id, driver_id, vehicle_id, kind, installment_number, description, period_start, period_end,
      days, period_days, due_date, base_amount
    ) values (
      r.id, r.driver_id, r.vehicle_id, 'km_excedente',
      coalesce((select max(installment_number) from public.receivables where rental_id = r.id and kind = 'km_excedente'), 0) + 1,
      format('%s km excedentes × R$ %s', private.fmt_int((calc ->> 'km_excess')::bigint), replace(to_char(r.excess_km_fee, 'FM999990.00'), '.', ',')),
      r.start_date, p_end, 1, 1, p_end, (calc ->> 'excess_amount')::numeric
    );
  end if;

  update public.rental_vehicles set end_date = p_end, odometer_end = p_odometer_end where id = seg.id;
  update public.rentals set status = 'encerrada', actual_end_date = p_end, status_reason = nullif(btrim(p_notes), '')
   where id = r.id;
  perform private.set_vehicle_status(r.vehicle_id, p_vehicle_status, p_odometer_end);
  perform private.log_rental_event(r.id, 'encerrada',
    format('Locação encerrada em %s. Km rodados: %s.%s%s', to_char(p_end, 'DD/MM/YYYY'), private.fmt_int((calc ->> 'km_driven')::bigint),
           case when (calc ->> 'km_excess')::int > 0 then format(' Km excedentes: %s.', private.fmt_int((calc ->> 'km_excess')::bigint)) else '' end,
           coalesce(' ' || nullif(btrim(p_notes), ''), '')),
    calc || jsonb_build_object('odometer_end', p_odometer_end, 'vehicle_status', p_vehicle_status));
  perform private.rental_op_off();
  return calc;
end;
$$;

-- Cancelamento: antes do início (equipe) ou de locação ativa (admin/gerente).
create or replace function public.rental_cancel(p_id uuid, p_reason text, p_vehicle_status public.vehicle_status default 'disponivel')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_id);
  v_canceled integer := 0;
begin
  if nullif(btrim(p_reason), '') is null then
    raise exception 'Informe o motivo do cancelamento.' using errcode = '22023';
  end if;
  if r.status in ('encerrada', 'cancelada') then
    raise exception 'Locação já encerrada ou cancelada.' using errcode = 'P0001';
  end if;

  perform private.rental_op_on();
  if r.status in ('ativa', 'suspensa') then
    if not private.has_role('admin', 'gerente') then
      raise exception 'Somente administradores e gerentes cancelam uma locação em andamento.' using errcode = '42501';
    end if;
    if exists (select 1 from public.receivables where rental_id = r.id and (amount_paid > 0 or status in ('pago', 'parcialmente_pago'))) then
      raise exception 'Há pagamentos registrados: encerre a locação em vez de cancelar.' using errcode = 'P0001';
    end if;
    if p_vehicle_status not in ('disponivel', 'em_manutencao', 'indisponivel') then
      raise exception 'Situação inválida para o veículo devolvido.' using errcode = '22023';
    end if;
    update public.receivables
       set status = 'cancelado', canceled_at = now(), canceled_reason = 'Locação cancelada.'
     where rental_id = r.id and status = 'em_aberto';
    get diagnostics v_canceled = row_count;
    update public.rental_vehicles set end_date = greatest(start_date, private.today_br())
     where rental_id = r.id and end_date is null;
    perform private.set_vehicle_status(r.vehicle_id, p_vehicle_status);
  end if;

  update public.rentals set status = 'cancelada', status_reason = left(btrim(p_reason), 500) where id = r.id;
  perform private.log_rental_event(r.id, 'cancelada',
    format('Locação cancelada: %s.%s', left(btrim(p_reason), 500),
           case when v_canceled > 0 then format(' %s parcela(s) cancelada(s).', v_canceled) else '' end));
  perform private.rental_op_off();
end;
$$;

revoke all on function
  public.rental_activate(uuid, integer),
  public.rental_suspend(uuid, text),
  public.rental_resume(uuid),
  public.rental_renew(uuid, date, text),
  public.rental_amend(uuid, date, public.billing_period, numeric, numeric, numeric, text),
  public.rental_change_vehicle(uuid, uuid, date, integer, integer, public.vehicle_status, text),
  public.rental_close_preview(uuid, date, integer),
  public.rental_close(uuid, date, integer, public.vehicle_status, text),
  public.rental_cancel(uuid, text, public.vehicle_status),
  public.rental_schedule_preview(date, date, date, public.billing_period, numeric, numeric, numeric)
from public, anon;

grant execute on function
  public.rental_activate(uuid, integer),
  public.rental_suspend(uuid, text),
  public.rental_resume(uuid),
  public.rental_renew(uuid, date, text),
  public.rental_amend(uuid, date, public.billing_period, numeric, numeric, numeric, text),
  public.rental_change_vehicle(uuid, uuid, date, integer, integer, public.vehicle_status, text),
  public.rental_close_preview(uuid, date, integer),
  public.rental_close(uuid, date, integer, public.vehicle_status, text),
  public.rental_cancel(uuid, text, public.vehicle_status),
  public.rental_schedule_preview(date, date, date, public.billing_period, numeric, numeric, numeric)
to authenticated;

-- Funções internas: sem execução direta pela API.
revoke all on function
  private.generate_rent_receivables(uuid, date, date, date),
  private.extend_rental(public.rentals, date),
  private.rental_close_calc(public.rentals, date, integer),
  private.lock_rental(uuid),
  private.set_vehicle_status(uuid, public.vehicle_status, integer),
  private.log_rental_event(uuid, public.rental_event_kind, text, jsonb),
  private.fmt_int(bigint)
from public, anon, authenticated;
