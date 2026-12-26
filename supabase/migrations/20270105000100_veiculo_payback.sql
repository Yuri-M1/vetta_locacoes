-- =============================================================================
-- Payback do veículo (26/12/2026)
--
-- Pedido do usuário: payback = valor de aquisição − parcelas de aluguel recebidas. Mostrar quanto
-- falta para as receitas empatarem com o investimento e a previsão de quando isso acontece.
--
-- Regras:
-- - Recebido = soma dos recebimentos não estornados de parcelas de ALUGUEL do veículo (inclui juros e
--   multa pagos junto; quilometragem excedente e caução ficam fora). Despesas não entram, conforme o pedido.
-- - Alcançado: data do recebimento em que o acumulado chegou ao valor de aquisição.
-- - Previsão (não alcançado):
--   1) parcelas de aluguel em aberto do veículo, por vencimento (em atraso contam como pagas hoje);
--   2) se não bastarem, o ritmo do aluguel da locação ATIVA (semanal → × 365/12 ÷ 7 por mês),
--      contado depois da última parcela em aberto;
--   3) sem locação ativa, a média mensal recebida nos últimos 90 dias;
--   4) sem nada disso, não há previsão.
-- =============================================================================

create or replace function public.vehicle_payback(p_vehicle uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_month constant numeric := 365.0 / 12;
  v_today date := private.today_br();
  v_acq numeric;
  v_acq_date date;
  v_received numeric := 0;
  v_reached_on date;
  v_remaining numeric;
  v_rest numeric;
  v_open numeric := 0;
  v_overdue numeric := 0;
  v_cursor date;
  v_used_scheduled boolean := false;
  v_forecast date;
  v_method text;
  v_pace numeric;
  v_rental record;
  r record;
begin
  perform private.require_finance();
  select acquisition_value, acquisition_date into v_acq, v_acq_date
    from public.vehicles where id = p_vehicle and deleted_at is null;
  if not found then
    raise exception 'Veículo não encontrado.' using errcode = 'P0002';
  end if;

  select coalesce(sum(p.amount), 0) into v_received
    from public.payments p
    join public.receivables rc on rc.id = p.receivable_id
   where rc.vehicle_id = p_vehicle and rc.kind = 'aluguel' and p.reversed_at is null;

  select coalesce(sum(balance_amount), 0), coalesce(sum(balance_amount) filter (where due_date < v_today), 0)
    into v_open, v_overdue
    from public.receivables
   where vehicle_id = p_vehicle and kind = 'aluguel' and status in ('em_aberto', 'parcialmente_pago') and balance_amount > 0;

  select rt.number, rt.billing_period, rt.rent_amount + rt.fee_amount - rt.discount_amount as per_period
    into v_rental
    from public.rentals rt
   where rt.vehicle_id = p_vehicle and rt.status = 'ativa'
   order by rt.start_date desc limit 1;

  if v_acq is null or v_acq <= 0 then
    return jsonb_build_object(
      'status', 'sem_valor', 'acquisition_value', v_acq, 'acquisition_date', v_acq_date, 'received', v_received,
      'open_scheduled', v_open, 'overdue', v_overdue, 'active_rental', v_rental.number);
  end if;

  v_remaining := greatest(v_acq - v_received, 0);

  if v_remaining = 0 then
    select x.paid_on into v_reached_on
      from (select p.paid_on, sum(p.amount) over (order by p.paid_on, p.created_at, p.id) as acc
              from public.payments p
              join public.receivables rc on rc.id = p.receivable_id
             where rc.vehicle_id = p_vehicle and rc.kind = 'aluguel' and p.reversed_at is null) x
     where x.acc >= v_acq
     order by x.paid_on limit 1;
    return jsonb_build_object(
      'status', 'alcancado', 'acquisition_value', v_acq, 'acquisition_date', v_acq_date, 'received', v_received,
      'remaining', 0, 'progress_pct', round(v_received / v_acq * 100, 2), 'reached_on', v_reached_on,
      'months_to_reach', case when v_acq_date is not null and v_reached_on is not null
                              then round((v_reached_on - v_acq_date) / c_month, 1) end,
      'open_scheduled', v_open, 'overdue', v_overdue, 'active_rental', v_rental.number);
  end if;

  -- 1) Parcelas em aberto, pela ordem de vencimento.
  v_rest := v_remaining;
  v_cursor := v_today;
  for r in
    select greatest(due_date, v_today) as d, balance_amount as amt
      from public.receivables
     where vehicle_id = p_vehicle and kind = 'aluguel' and status in ('em_aberto', 'parcialmente_pago') and balance_amount > 0
     order by due_date, installment_number
  loop
    v_used_scheduled := true;
    v_rest := v_rest - r.amt;
    v_cursor := r.d;
    if v_rest <= 0 then
      v_forecast := r.d;
      v_method := 'parcelas';
      exit;
    end if;
  end loop;

  -- 2) e 3) Ritmo mensal para o que as parcelas em aberto não cobrem.
  if v_forecast is null then
    if v_rental.per_period is not null and v_rental.per_period > 0 then
      v_pace := round(case when v_rental.billing_period = 'semanal' then v_rental.per_period / 7 * c_month else v_rental.per_period end, 2);
      v_method := case when v_used_scheduled then 'parcelas_e_aluguel' else 'aluguel_atual' end;
    else
      select round(coalesce(sum(p.amount), 0) / 3, 2) into v_pace
        from public.payments p
        join public.receivables rc on rc.id = p.receivable_id
       where rc.vehicle_id = p_vehicle and rc.kind = 'aluguel' and p.reversed_at is null and p.paid_on > v_today - 90;
      v_method := case when v_pace > 0 then 'media_recebimentos' else 'sem_previsao' end;
    end if;
    if v_pace > 0 then
      v_forecast := v_cursor + ceil(v_rest / v_pace * c_month)::integer;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'em_andamento', 'acquisition_value', v_acq, 'acquisition_date', v_acq_date, 'received', v_received,
    'remaining', v_remaining, 'progress_pct', round(v_received / v_acq * 100, 2),
    'open_scheduled', v_open, 'overdue', v_overdue, 'active_rental', v_rental.number,
    'monthly_pace', v_pace, 'method', v_method, 'forecast_date', v_forecast,
    'months_to_forecast', case when v_forecast is not null then round((v_forecast - v_today) / c_month, 1) end,
    'months_since_acquisition', case when v_acq_date is not null then round((v_today - v_acq_date) / c_month, 1) end);
end;
$$;
comment on function public.vehicle_payback(uuid) is
  'Payback do veículo: aquisição − aluguel recebido, quanto falta e previsão (parcelas em aberto + ritmo do aluguel ativo).';
revoke all on function public.vehicle_payback(uuid) from public, anon;
grant execute on function public.vehicle_payback(uuid) to authenticated;
