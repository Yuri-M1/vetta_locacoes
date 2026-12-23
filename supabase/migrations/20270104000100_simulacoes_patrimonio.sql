-- =============================================================================
-- Simulações de locação: patrimônio da locação × aplicação (23/12/2026)
--
-- Raciocínio pedido pelo usuário: quem compra o veículo por R$ X recupera o capital com o aluguel
-- (payback) e, depois disso, ainda tem o veículo — que vale X menos a desvalorização do período.
-- Quem aplica os mesmos R$ X tem X com juros compostos à taxa da "aplicação de comparação".
--
--   Patrimônio da locação (mês n) = lucro mensal × n + valor do veículo no mês n
--   Valor do veículo (mês n)      = valor de compra × (1 − desvalorização anual)^(n ÷ 12)
--   Patrimônio da aplicação (n)   = valor de compra × (1 + taxa mensal)^n
--
-- Premissas: a desvalorização parte do valor real de compra e é composta ao ano (proporcional por
-- mês); o lucro do aluguel é somado sem render juros (não é reaplicado); sem impostos nem custo de
-- venda do veículo. A busca dos meses de virada vai até 120 meses (10 anos).
-- =============================================================================

alter table public.rental_simulations
  add column depreciation_annual_pct numeric(5,2) not null default 10.00
    check (depreciation_annual_pct >= 0 and depreciation_annual_pct <= 50);
comment on column public.rental_simulations.depreciation_annual_pct is
  'Desvalorização anual do veículo (%), composta, sobre o valor real de compra. Usada na comparação de patrimônio com a aplicação.';

-- Valor do veículo após n meses de desvalorização composta anual.
create or replace function private.rental_simulation_vehicle_value(p_purchase numeric, p_depreciation_pct numeric, p_months integer)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(greatest(coalesce(p_purchase, 0), 0)
               * power(1 - least(greatest(coalesce(p_depreciation_pct, 0), 0), 100) / 100, greatest(coalesce(p_months, 0), 0) / 12.0), 2);
$$;
comment on function private.rental_simulation_vehicle_value(numeric, numeric, integer) is
  'Valor do veículo após n meses: compra × (1 − desvalorização anual)^(n ÷ 12).';

-- Valor aplicado após n meses de juros compostos mensais.
create or replace function private.rental_simulation_benchmark_value(p_purchase numeric, p_rate_pct numeric, p_months integer)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(greatest(coalesce(p_purchase, 0), 0)
               * power(1 + greatest(coalesce(p_rate_pct, 0), 0) / 100, greatest(coalesce(p_months, 0), 0)), 2);
$$;
comment on function private.rental_simulation_benchmark_value(numeric, numeric, integer) is
  'Capital aplicado após n meses: compra × (1 + taxa mensal)^n.';

revoke all on function private.rental_simulation_vehicle_value(numeric, numeric, integer) from public;
revoke all on function private.rental_simulation_benchmark_value(numeric, numeric, integer) from public;
grant execute on function private.rental_simulation_vehicle_value(numeric, numeric, integer) to authenticated, service_role;
grant execute on function private.rental_simulation_benchmark_value(numeric, numeric, integer) to authenticated, service_role;

-- O retorno da função de cálculo ganha colunas: recria a função e as visões que dependem dela.
drop view public.rental_simulation_type_summary;
drop view public.rental_simulation_results;
drop function private.rental_simulation_metrics(jsonb);

create function private.rental_simulation_metrics(p jsonb)
returns table (
  days_month               numeric,
  rented_days_month        numeric,
  occupancy_pct            numeric,
  revenue_month            numeric,
  revenue_year             numeric,
  costs                    jsonb,
  costs_month              numeric,
  costs_year               numeric,
  profit_month             numeric,
  profit_year              numeric,
  roi_month_pct            numeric,
  roi_year_pct             numeric,
  margin_pct               numeric,
  payback_months           integer,
  min_weekly_rent          numeric,
  benchmark_rate           numeric,
  benchmark_month          numeric,
  benchmark_year           numeric,
  benchmark_year_pct       numeric,
  benchmark_diff_month     numeric,
  benchmark_diff_year      numeric,
  benchmark_weekly_rent    numeric,
  fipe_diff_pct            numeric,
  depreciation_annual_pct  numeric,
  payback_vehicle_value    numeric,
  payback_rental_wealth    numeric,
  payback_benchmark_wealth numeric,
  payback_wealth_diff      numeric,
  wealth_lead_month        integer,
  wealth_overtake_month    integer
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_days constant numeric := 365.0 / 12;
  c_horizon constant integer := 120;
  v_purchase numeric := coalesce((p ->> 'purchase_price')::numeric, 0);
  v_fipe numeric := nullif(coalesce((p ->> 'fipe_value')::numeric, 0), 0);
  v_weekly numeric := greatest(coalesce((p ->> 'weekly_rent')::numeric, 0), 0);
  v_idle numeric := least(greatest(coalesce((p ->> 'idle_days_month')::numeric, 0), 0), c_days);
  v_rate numeric := greatest(coalesce((p ->> 'benchmark_rate')::numeric, 0), 0);
  v_dep numeric := least(greatest(coalesce((p ->> 'depreciation_annual_pct')::numeric, 0), 0), 100);
  v_rented numeric := c_days - v_idle;
  v_revenue numeric;
  v_fixed_month numeric := 0;   -- despesas que não dependem do aluguel (exatas, sem arredondar)
  v_fixed_year numeric := 0;
  v_pct numeric := 0;           -- soma dos percentuais sobre o aluguel
  v_items jsonb := '[]';
  v_amount numeric;
  v_month numeric;
  v_rental numeric;
  v_bench numeric;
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

  -- Patrimônio: locação (lucro acumulado + veículo depreciado) × aplicação (juros compostos).
  depreciation_annual_pct := v_dep;
  if payback_months is not null then
    payback_vehicle_value := private.rental_simulation_vehicle_value(v_purchase, v_dep, payback_months);
    payback_rental_wealth := profit_month * payback_months + payback_vehicle_value;
    payback_benchmark_wealth := private.rental_simulation_benchmark_value(v_purchase, v_rate, payback_months);
    payback_wealth_diff := payback_rental_wealth - payback_benchmark_wealth;
  end if;
  -- Primeiro mês em que a locação fica à frente e, depois dele, o mês em que a aplicação a alcança.
  if v_purchase > 0 then
    for m in 1 .. c_horizon loop
      v_rental := profit_month * m + private.rental_simulation_vehicle_value(v_purchase, v_dep, m);
      v_bench := private.rental_simulation_benchmark_value(v_purchase, v_rate, m);
      if wealth_lead_month is null then
        if v_rental > v_bench then
          wealth_lead_month := m;
        end if;
      elsif v_bench >= v_rental then
        wealth_overtake_month := m;
        exit;
      end if;
    end loop;
  end if;
  return next;
end;
$$;
comment on function private.rental_simulation_metrics(jsonb) is
  'Cálculo oficial da simulação de locação (lucro, rentabilidade, payback, comparação com a aplicação e patrimônio com o veículo depreciado).';
revoke all on function private.rental_simulation_metrics(jsonb) from public;
grant execute on function private.rental_simulation_metrics(jsonb) to authenticated, service_role;

create view public.rental_simulation_results
with (security_invoker = true)
as
select s.id, m.*
  from public.rental_simulations s
 cross join lateral private.rental_simulation_metrics(to_jsonb(s)) m;
comment on view public.rental_simulation_results is 'Resultados calculados de cada simulação de locação.';
revoke all on public.rental_simulation_results from anon;
grant select on public.rental_simulation_results to authenticated;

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

-- Projeção mês a mês: fluxo (lucro × rendimento acumulados) e patrimônio (com o veículo depreciado).
drop function public.rental_simulation_projection(uuid, integer);
create function public.rental_simulation_projection(p_id uuid, p_months integer default 36)
returns table (
  month            integer,
  vehicle          numeric,
  benchmark        numeric,
  investment       numeric,
  vehicle_value    numeric,
  rental_wealth    numeric,
  benchmark_wealth numeric
)
language sql
stable
set search_path = ''
as $$
  select g.m,
         r.profit_month * g.m,
         private.rental_simulation_benchmark_value(s.purchase_price, s.benchmark_rate, g.m) - s.purchase_price,
         s.purchase_price,
         private.rental_simulation_vehicle_value(s.purchase_price, s.depreciation_annual_pct, g.m),
         r.profit_month * g.m + private.rental_simulation_vehicle_value(s.purchase_price, s.depreciation_annual_pct, g.m),
         private.rental_simulation_benchmark_value(s.purchase_price, s.benchmark_rate, g.m)
    from public.rental_simulations s
    join public.rental_simulation_results r on r.id = s.id
   cross join generate_series(0, least(greatest(coalesce(p_months, 36), 1), 120)) as g (m)
   where s.id = p_id
   order by g.m;
$$;
comment on function public.rental_simulation_projection(uuid, integer) is
  'Projeção mensal da simulação: lucro e rendimento acumulados, valor do veículo e patrimônio da locação × aplicação.';
revoke all on function public.rental_simulation_projection(uuid, integer) from public, anon;
grant execute on function public.rental_simulation_projection(uuid, integer) to authenticated;
