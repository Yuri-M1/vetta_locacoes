-- =============================================================================
-- Simulações de locação (23/12/2026): estudo de compra de carro para locar a motoristas de app.
-- O cálculo oficial fica aqui (private.rental_simulation_metrics): receita, despesas, lucro mensal e
-- anual (R$ e % sobre o valor de compra), payback e comparação com uma aplicação de referência (CDB).
-- Premissas:
-- - Mês médio de 365 ÷ 12 = 30,42 dias; o carro fica parado "dias parados por mês" e o aluguel é
--   proporcional aos dias locados (aluguel semanal ÷ 7 por dia).
-- - Despesas anuais entram por 1/12 ao mês; as "outras despesas" podem ser por mês, por ano ou um
--   percentual do aluguel recebido (ex.: fundo de reserva de 10%).
-- - Investimento = valor real de compra. Payback = primeiro mês em que o lucro acumulado alcança o
--   investimento. Não considera desvalorização do carro, financiamento nem impostos sobre a receita.
-- - Aplicação de referência: juros compostos à taxa mensal informada (padrão 1% a.m.).
-- =============================================================================

create table public.rental_simulations (
  id                 uuid primary key default gen_random_uuid(),
  number             bigint generated always as identity unique,
  vehicle_model      text not null check (char_length(btrim(vehicle_model)) between 2 and 150),
  model_year         smallint not null check (model_year between 1950 and 2100),
  app_category       text not null check (char_length(btrim(app_category)) between 2 and 80),
  fipe_value         numeric(14,2) not null check (fipe_value > 0),
  fipe_code          text check (fipe_code is null or char_length(fipe_code) <= 20),
  fipe_reference     text check (fipe_reference is null or char_length(fipe_reference) <= 40),
  purchase_price     numeric(14,2) not null check (purchase_price > 0),
  ipva_annual        numeric(14,2) not null default 0 check (ipva_annual >= 0),
  licensing_annual   numeric(14,2) not null default 0 check (licensing_annual >= 0),
  insurance_annual   numeric(14,2) not null default 0 check (insurance_annual >= 0),
  tracker_annual     numeric(14,2) not null default 0 check (tracker_annual >= 0),
  oil_annual         numeric(14,2) not null default 0 check (oil_annual >= 0),
  suspension_annual  numeric(14,2) not null default 0 check (suspension_annual >= 0),
  tires_annual       numeric(14,2) not null default 0 check (tires_annual >= 0),
  other_costs        jsonb not null default '[]',
  weekly_rent        numeric(14,2) not null check (weekly_rent > 0),
  idle_days_month    numeric(4,1) not null default 0 check (idle_days_month >= 0 and idle_days_month < 30),
  benchmark_rate     numeric(5,2) not null default 1.00 check (benchmark_rate >= 0 and benchmark_rate <= 10),
  notes              text check (notes is null or char_length(notes) <= 2000),
  created_by         uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
comment on table public.rental_simulations is
  'Simulação de rentabilidade de um carro para locação a motoristas de app. Resultados em public.rental_simulation_results.';
comment on column public.rental_simulations.app_category is 'Categoria em que o carro roda no app (ex.: Uber Black, Comfort). Texto livre.';
comment on column public.rental_simulations.other_costs is
  'Outras despesas: [{label, amount, frequency}], frequency = mensal | anual | percentual (% do aluguel recebido).';
comment on column public.rental_simulations.idle_days_month is 'Dias por mês em que o carro fica sem locação (margem de segurança).';
comment on column public.rental_simulations.benchmark_rate is 'Rentabilidade mensal da aplicação de referência (ex.: CDB a 1% a.m.).';
create index rental_simulations_created_idx on public.rental_simulations (created_at desc);

create or replace function private.guard_rental_simulation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_by := coalesce((select auth.uid()), old.updated_by);
  end if;
  new.vehicle_model := btrim(new.vehicle_model);
  new.app_category := btrim(new.app_category);
  if jsonb_typeof(new.other_costs) <> 'array' or jsonb_array_length(new.other_costs) > 20 then
    raise exception 'Informe no máximo 20 outras despesas.' using errcode = '23514';
  end if;
  if exists (
    select 1 from jsonb_array_elements(new.other_costs) c
     where jsonb_typeof(c) <> 'object'
        or jsonb_typeof(c -> 'label') is distinct from 'string'
        or char_length(btrim(c ->> 'label')) not between 2 and 80
        or jsonb_typeof(c -> 'amount') is distinct from 'number'
        or (c ->> 'amount')::numeric < 0
        or (c ->> 'amount')::numeric > 10000000
        or coalesce(c ->> 'frequency', '') not in ('mensal', 'anual', 'percentual')
        or ((c ->> 'frequency') = 'percentual' and (c ->> 'amount')::numeric > 100)
  ) then
    raise exception 'Outra despesa inválida: informe descrição (2 a 80 caracteres), valor e periodicidade (por mês, por ano ou %% do aluguel).'
      using errcode = '23514';
  end if;
  if (select coalesce(sum((c ->> 'amount')::numeric), 0) from jsonb_array_elements(new.other_costs) c
       where c ->> 'frequency' = 'percentual') >= 100 then
    raise exception 'A soma das despesas em %% do aluguel precisa ser menor que 100%%.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger rental_simulations_guard before insert or update on public.rental_simulations
  for each row execute function private.guard_rental_simulation();
create trigger rental_simulations_set_updated_at before update on public.rental_simulations
  for each row execute function private.set_updated_at();
create trigger rental_simulations_audit after insert or update or delete on public.rental_simulations
  for each row execute function private.audit_row_change();

alter table public.rental_simulations enable row level security;
create policy rental_simulations_select_finance on public.rental_simulations for select to authenticated
  using (private.has_role('admin', 'gerente'));
create policy rental_simulations_insert_finance on public.rental_simulations for insert to authenticated
  with check (private.has_role('admin', 'gerente'));
create policy rental_simulations_update_finance on public.rental_simulations for update to authenticated
  using (private.has_role('admin', 'gerente')) with check (private.has_role('admin', 'gerente'));
create policy rental_simulations_delete_finance on public.rental_simulations for delete to authenticated
  using (private.has_role('admin', 'gerente'));
revoke all on public.rental_simulations from anon;
revoke truncate on public.rental_simulations from authenticated;

-- -----------------------------------------------------------------------------
-- Cálculo oficial (função pura: recebe as premissas em JSON, com as chaves das colunas acima)
-- -----------------------------------------------------------------------------
create or replace function private.rental_simulation_metrics(p jsonb)
returns table (
  days_month            numeric,
  rented_days_month     numeric,
  occupancy_pct         numeric,
  revenue_month         numeric,
  revenue_year          numeric,
  costs                 jsonb,
  costs_month           numeric,
  costs_year            numeric,
  profit_month          numeric,
  profit_year           numeric,
  roi_month_pct         numeric,
  roi_year_pct          numeric,
  margin_pct            numeric,
  payback_months        integer,
  min_weekly_rent       numeric,
  benchmark_rate        numeric,
  benchmark_month       numeric,
  benchmark_year        numeric,
  benchmark_year_pct    numeric,
  benchmark_diff_month  numeric,
  benchmark_diff_year   numeric,
  benchmark_weekly_rent numeric,
  fipe_diff_pct         numeric
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_days constant numeric := 365.0 / 12;
  v_purchase numeric := coalesce((p ->> 'purchase_price')::numeric, 0);
  v_fipe numeric := nullif(coalesce((p ->> 'fipe_value')::numeric, 0), 0);
  v_weekly numeric := greatest(coalesce((p ->> 'weekly_rent')::numeric, 0), 0);
  v_idle numeric := least(greatest(coalesce((p ->> 'idle_days_month')::numeric, 0), 0), c_days);
  v_rate numeric := greatest(coalesce((p ->> 'benchmark_rate')::numeric, 0), 0);
  v_rented numeric := c_days - v_idle;
  v_revenue numeric;
  v_fixed_month numeric := 0;   -- despesas que não dependem do aluguel (exatas, sem arredondar)
  v_fixed_year numeric := 0;
  v_pct numeric := 0;           -- soma dos percentuais sobre o aluguel
  v_items jsonb := '[]';
  v_amount numeric;
  v_month numeric;
  r record;
begin
  v_revenue := round(v_weekly / 7 * v_rented, 2);
  days_month := round(c_days, 2);
  rented_days_month := round(v_rented, 2);
  occupancy_pct := round(v_rented / c_days * 100, 2);
  revenue_month := v_revenue;
  revenue_year := v_revenue * 12;

  -- Despesas anuais fixas do formulário.
  for r in
    select * from (values
      (1, 'IPVA', 'ipva_annual'), (2, 'Licenciamento', 'licensing_annual'), (3, 'Seguro veicular', 'insurance_annual'),
      (4, 'Rastreador e bloqueador', 'tracker_annual'), (5, 'Troca de óleo', 'oil_annual'), (6, 'Suspensão', 'suspension_annual'),
      (7, 'Pneus', 'tires_annual')) as t (ord, label, key)
    order by ord
  loop
    v_amount := greatest(coalesce((p ->> r.key)::numeric, 0), 0);
    if v_amount > 0 then
      v_fixed_month := v_fixed_month + v_amount / 12;
      v_fixed_year := v_fixed_year + v_amount;
      v_items := v_items || jsonb_build_object('label', r.label, 'frequency', 'anual', 'amount', v_amount,
                                               'monthly', round(v_amount / 12, 2), 'annual', v_amount);
    end if;
  end loop;

  -- Outras despesas (por mês, por ano ou % do aluguel recebido).
  for r in
    select c ->> 'label' as label, coalesce(c ->> 'frequency', 'mensal') as frequency,
           greatest(coalesce((c ->> 'amount')::numeric, 0), 0) as amount
      from jsonb_array_elements(case when jsonb_typeof(p -> 'other_costs') = 'array' then p -> 'other_costs' else '[]' end)
           with ordinality as e (c, ord)
     order by ord
  loop
    if r.frequency = 'percentual' then
      v_pct := v_pct + r.amount;
      v_month := round(v_revenue * r.amount / 100, 2);
      v_items := v_items || jsonb_build_object('label', r.label, 'frequency', r.frequency, 'amount', r.amount,
                                               'monthly', v_month, 'annual', v_month * 12);
    elsif r.frequency = 'anual' then
      v_fixed_month := v_fixed_month + r.amount / 12;
      v_fixed_year := v_fixed_year + r.amount;
      v_items := v_items || jsonb_build_object('label', r.label, 'frequency', r.frequency, 'amount', r.amount,
                                               'monthly', round(r.amount / 12, 2), 'annual', r.amount);
    else
      v_fixed_month := v_fixed_month + r.amount;
      v_fixed_year := v_fixed_year + r.amount * 12;
      v_items := v_items || jsonb_build_object('label', r.label, 'frequency', 'mensal', 'amount', r.amount,
                                               'monthly', r.amount, 'annual', r.amount * 12);
    end if;
  end loop;

  costs := v_items;
  costs_month := round(v_fixed_month + v_revenue * v_pct / 100, 2);
  costs_year := round(v_fixed_year + v_revenue * 12 * v_pct / 100, 2);
  profit_month := revenue_month - costs_month;
  profit_year := revenue_year - costs_year;
  roi_month_pct := case when v_purchase > 0 then round(profit_month / v_purchase * 100, 2) end;
  roi_year_pct := case when v_purchase > 0 then round(profit_year / v_purchase * 100, 2) end;
  margin_pct := case when v_revenue > 0 then round(profit_month / v_revenue * 100, 2) end;
  payback_months := case when profit_month > 0 and v_purchase > 0 then ceil(v_purchase / profit_month)::integer end;

  benchmark_rate := v_rate;
  benchmark_month := round(v_purchase * v_rate / 100, 2);
  benchmark_year_pct := round((power(1 + v_rate / 100, 12) - 1) * 100, 2);
  benchmark_year := round(v_purchase * (power(1 + v_rate / 100, 12) - 1), 2);
  benchmark_diff_month := profit_month - benchmark_month;
  benchmark_diff_year := profit_year - benchmark_year;

  -- Aluguel semanal que zera o lucro e o que empata com a aplicação de referência:
  -- receita × (1 − %/100) − despesas fixas = alvo  ⇒  receita = (fixas + alvo) / (1 − %/100).
  if v_rented > 0 and v_pct < 100 then
    min_weekly_rent := round(ceil(v_fixed_month / (1 - v_pct / 100) / v_rented * 7 * 100) / 100, 2);
    benchmark_weekly_rent := round(ceil((v_fixed_month + v_purchase * v_rate / 100) / (1 - v_pct / 100) / v_rented * 7 * 100) / 100, 2);
  end if;

  fipe_diff_pct := case when v_fipe is not null then round((v_fipe - v_purchase) / v_fipe * 100, 2) end;
  return next;
end;
$$;
comment on function private.rental_simulation_metrics(jsonb) is
  'Cálculo oficial da simulação de locação (lucro, rentabilidade, payback e comparação com a aplicação de referência).';
revoke all on function private.rental_simulation_metrics(jsonb) from public;
grant execute on function private.rental_simulation_metrics(jsonb) to authenticated, service_role;

-- Resultados de cada simulação salva (a RLS da tabela vale para quem consulta).
create view public.rental_simulation_results
with (security_invoker = true)
as
select s.id, m.*
  from public.rental_simulations s
 cross join lateral private.rental_simulation_metrics(to_jsonb(s)) m;
comment on view public.rental_simulation_results is 'Resultados calculados de cada simulação de locação.';
revoke all on public.rental_simulation_results from anon;
grant select on public.rental_simulation_results to authenticated;

-- Prévia do cálculo enquanto o formulário é preenchido (mesma regra, sem gravar).
create or replace function public.rental_simulation_preview(p_data jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if not private.has_role('admin', 'gerente') then
    raise exception 'Somente administradores e gerentes acessam as simulações.' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Dados da simulação inválidos.' using errcode = '22023';
  end if;
  return (select to_jsonb(m) from private.rental_simulation_metrics(p_data) m);
end;
$$;
revoke all on function public.rental_simulation_preview(jsonb) from public, anon;
grant execute on function public.rental_simulation_preview(jsonb) to authenticated;

-- Acumulado mês a mês: lucro do carro × rendimento da aplicação de referência sobre o mesmo valor.
create or replace function public.rental_simulation_projection(p_id uuid, p_months integer default 36)
returns table (month integer, vehicle numeric, benchmark numeric, investment numeric)
language sql
stable
set search_path = ''
as $$
  select g.m, r.profit_month * g.m,
         round(s.purchase_price * (power(1 + s.benchmark_rate / 100, g.m) - 1), 2),
         s.purchase_price
    from public.rental_simulations s
    join public.rental_simulation_results r on r.id = s.id
   cross join generate_series(0, least(greatest(coalesce(p_months, 36), 1), 120)) as g (m)
   where s.id = p_id
   order by g.m;
$$;
revoke all on function public.rental_simulation_projection(uuid, integer) from public, anon;
grant execute on function public.rental_simulation_projection(uuid, integer) to authenticated;
