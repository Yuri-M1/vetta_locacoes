-- =============================================================================
-- Fase 6 — Dashboard executivo
-- Séries mensais, resultado por veículo (com filtros de veículo e motorista) e
-- distribuição das despesas por categoria. Todos os valores vêm das mesmas regras
-- de public.finance_summary: competência pelos vencimentos/datas de serviço, caixa
-- pelos pagamentos, cauções fora da receita, parcelas canceladas fora de tudo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Evolução mensal. Cada mês é o recorte [início do mês, fim do mês] ∩ [p_from, p_to],
-- calculado por public.finance_summary — os totais dos meses somam exatamente o
-- resumo do período inteiro (sem dupla contagem).
-- Inadimplência do mês: saldo hoje em atraso das parcelas que venceram naquele mês,
-- sobre o total que já venceu nele. Meses sem vencimento passado ficam sem taxa (null).
-- -----------------------------------------------------------------------------
create or replace function public.finance_monthly(
  p_from date,
  p_to date,
  p_vehicle uuid default null,
  p_driver uuid default null
)
returns table (
  month date,
  rent numeric,
  revenue numeric,
  received numeric,
  maintenance numeric,
  maintenance_paid numeric,
  expenses numeric,
  expenses_paid numeric,
  result_competence numeric,
  result_cash numeric,
  due_to_date numeric,
  overdue numeric,
  default_rate numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_finance();
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if p_to - p_from > 3660 then
    raise exception 'O período máximo é de 10 anos.' using errcode = '22023';
  end if;

  return query
  with months as (
    select gs::date as m_start,
           greatest(gs::date, p_from) as m_from,
           least((gs + interval '1 month' - interval '1 day')::date, p_to) as m_to
      from generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month') gs
  ),
  s as (
    select m.m_start, public.finance_summary(m.m_from, m.m_to, p_vehicle, p_driver, null) as j
      from months m
  )
  select s.m_start,
         (s.j #>> '{competence,rent}')::numeric + (s.j #>> '{competence,km_excess}')::numeric,
         (s.j #>> '{competence,revenue}')::numeric,
         (s.j #>> '{cash,received}')::numeric,
         (s.j #>> '{competence,maintenance}')::numeric,
         (s.j #>> '{cash,maintenance_paid}')::numeric,
         (s.j #>> '{competence,expenses}')::numeric,
         (s.j #>> '{cash,expenses_paid}')::numeric,
         (s.j #>> '{competence,result}')::numeric,
         (s.j #>> '{cash,result}')::numeric,
         (s.j #>> '{receivables,due_to_date}')::numeric,
         (s.j #>> '{receivables,overdue}')::numeric,
         case when (s.j #>> '{receivables,due_to_date}')::numeric > 0
              then (s.j #>> '{receivables,default_rate}')::numeric end
    from s
   order by s.m_start;
end;
$$;

comment on function public.finance_monthly(date, date, uuid, uuid) is
  'Série mensal do dashboard (competência × caixa e inadimplência), recortada pelo período e pelos filtros.';

-- -----------------------------------------------------------------------------
-- Resultado por veículo: agora com filtros de veículo e motorista e margem (%).
-- Com filtro de motorista, só entram valores das locações dele (despesas
-- operacionais não pertencem a motorista e ficam de fora, como no resumo).
-- -----------------------------------------------------------------------------
drop function if exists public.finance_by_vehicle(date, date);

create function public.finance_by_vehicle(
  p_from date,
  p_to date,
  p_vehicle uuid default null,
  p_driver uuid default null
)
returns table (
  vehicle_id uuid,
  plate text,
  brand text,
  model text,
  vehicle_status public.vehicle_status,
  revenue numeric,
  received numeric,
  maintenance numeric,
  maintenance_paid numeric,
  expenses numeric,
  expenses_paid numeric,
  result_competence numeric,
  result_cash numeric,
  margin numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_general boolean := p_driver is null;
begin
  perform private.require_finance();
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if p_to - p_from > 3660 then
    raise exception 'O período máximo é de 10 anos.' using errcode = '22023';
  end if;
  return query
  with figures as (
    select v.id, v.plate, v.brand, v.model, v.status, v.deleted_at,
      coalesce((select sum(r.original_amount) from public.receivables r
                 where r.vehicle_id = v.id and r.status <> 'cancelado' and r.due_date between p_from and p_to
                   and (p_driver is null or r.driver_id = p_driver)), 0)
      + coalesce((select sum(case when a.kind = 'desconto' then -a.amount else a.amount end)
                    from public.receivable_adjustments a join public.receivables r on r.id = a.receivable_id
                   where r.vehicle_id = v.id and r.status <> 'cancelado' and a.reversed_at is null
                     and a.adjusted_on between p_from and p_to
                     and (p_driver is null or r.driver_id = p_driver)), 0) as revenue,
      coalesce((select sum(p.amount) from public.payments p
                 where p.vehicle_id = v.id and p.reversed_at is null and p.paid_on between p_from and p_to
                   and (p_driver is null or p.driver_id = p_driver)), 0) as received,
      coalesce((select sum(m.total_amount) from public.maintenance_records m
                  left join public.rentals rr on rr.id = m.rental_id
                 where m.vehicle_id = v.id and m.payment_status <> 'cancelado' and m.service_date between p_from and p_to
                   and (p_driver is null or rr.driver_id = p_driver)), 0) as maintenance,
      coalesce((select sum(m.total_amount) from public.maintenance_records m
                  left join public.rentals rr on rr.id = m.rental_id
                 where m.vehicle_id = v.id and m.payment_status = 'pago' and m.paid_on between p_from and p_to
                   and (p_driver is null or rr.driver_id = p_driver)), 0) as maintenance_paid,
      coalesce((select sum(e.amount) from public.expenses e
                 where v_general and e.vehicle_id = v.id and e.status <> 'cancelado'
                   and e.competence_date between p_from and p_to), 0) as expenses,
      coalesce((select sum(e.amount) from public.expenses e
                 where v_general and e.vehicle_id = v.id and e.status = 'pago'
                   and e.paid_on between p_from and p_to), 0) as expenses_paid
    from public.vehicles v
    where p_vehicle is null or v.id = p_vehicle
  )
  select f.id, f.plate, f.brand, f.model, f.status,
         f.revenue, f.received, f.maintenance, f.maintenance_paid, f.expenses, f.expenses_paid,
         f.revenue - f.maintenance - f.expenses,
         f.received - f.maintenance_paid - f.expenses_paid,
         case when f.revenue > 0 then round((f.revenue - f.maintenance - f.expenses) / f.revenue * 100, 1) end
    from figures f
   where (v_general and f.deleted_at is null)
      or f.revenue <> 0 or f.received <> 0 or f.maintenance <> 0 or f.expenses <> 0
      or f.maintenance_paid <> 0 or f.expenses_paid <> 0
   order by f.revenue - f.maintenance - f.expenses desc, f.plate;
end;
$$;

comment on function public.finance_by_vehicle(date, date, uuid, uuid) is
  'Resultado por veículo (competência e caixa) com margem sobre a receita; filtros opcionais de veículo e motorista.';

-- -----------------------------------------------------------------------------
-- Distribuição das despesas (competência): manutenção por categoria e despesas
-- operacionais por categoria. Com filtro de motorista, só manutenções das
-- locações dele (despesas operacionais ficam de fora).
-- -----------------------------------------------------------------------------
create or replace function public.expense_distribution(
  p_from date,
  p_to date,
  p_vehicle uuid default null,
  p_driver uuid default null
)
returns table (source text, category text, records bigint, total numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_finance();
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if p_to - p_from > 3660 then
    raise exception 'O período máximo é de 10 anos.' using errcode = '22023';
  end if;
  return query
  select d.source, d.category, d.records, d.total
    from (
      select 'manutencao'::text as source, c.name as category, count(*) as records, sum(m.total_amount) as total
        from public.maintenance_records m
        join public.maintenance_categories c on c.id = m.category_id
        left join public.rentals r on r.id = m.rental_id
       where m.payment_status <> 'cancelado' and m.service_date between p_from and p_to
         and (p_vehicle is null or m.vehicle_id = p_vehicle)
         and (p_driver is null or r.driver_id = p_driver)
       group by c.name
      union all
      select 'operacional'::text, e.category::text, count(*), sum(e.amount)
        from public.expenses e
       where p_driver is null and e.status <> 'cancelado' and e.competence_date between p_from and p_to
         and (p_vehicle is null or e.vehicle_id = p_vehicle)
       group by e.category
    ) d
   where d.total > 0
   order by d.total desc, d.category;
end;
$$;

comment on function public.expense_distribution(date, date, uuid, uuid) is
  'Despesas por categoria no período (manutenção e despesas operacionais, por competência).';

-- -----------------------------------------------------------------------------
-- Privilégios
-- -----------------------------------------------------------------------------
revoke all on function
  public.finance_monthly(date, date, uuid, uuid),
  public.finance_by_vehicle(date, date, uuid, uuid),
  public.expense_distribution(date, date, uuid, uuid)
from public, anon;

grant execute on function
  public.finance_monthly(date, date, uuid, uuid),
  public.finance_by_vehicle(date, date, uuid, uuid),
  public.expense_distribution(date, date, uuid, uuid)
to authenticated;
