-- =============================================================================
-- Ajustes de 21/12/2026 (2ª rodada)
-- 1) Pagamento após o uso: cada parcela vence no dia seguinte ao fim do seu período
--    (locação semanal ativada hoje → primeira parcela daqui a 7 dias).
-- 2) Fluxo previsto × realizado por semana ou por mês (gráfico do veículo).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Início do ciclo de cobrança a partir do primeiro vencimento.
-- Primeiro vencimento no fim do primeiro período completo → ciclo começa no início da
-- locação (sem proporcional). Antes disso → os dias até ele formam um período
-- proporcional, e os períodos completos começam no primeiro vencimento.
-- (Locações antigas guardavam o próprio início do ciclo como primeiro vencimento:
-- a mesma regra devolve o ciclo certo para elas.)
-- -----------------------------------------------------------------------------
create or replace function private.billing_anchor(p_start date, p_first_due date, p_period public.billing_period)
returns date
language sql
immutable
set search_path = ''
as $$
  select case when p_first_due >= (p_start + private.billing_step(p_period))::date then p_start else p_first_due end
$$;

revoke all on function private.billing_anchor(date, date, public.billing_period) from public, anon;
grant execute on function private.billing_anchor(date, date, public.billing_period) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Cronograma: mesmos períodos de antes; o vencimento passa a ser o dia seguinte ao fim
-- de cada período. O 3º parâmetro é o início do ciclo (billing_anchor).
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

  -- Período inicial proporcional (do início até a véspera do início do ciclo).
  if p_first_due > p_start then
    v_seq := v_seq + 1;
    seq := v_seq;
    period_start := p_start;
    period_end := least(p_first_due - 1, p_end);
    due_date := period_end + 1;
    days := period_end - period_start + 1;
    period_days := p_first_due - (p_first_due - v_step)::date;
    return next;
  end if;

  -- Períodos completos ancorados no início do ciclo (sem deriva de fim de mês).
  loop
    v_cur := (p_first_due + v_step * v_i)::date;
    exit when v_cur > p_end;
    v_next := (p_first_due + v_step * (v_i + 1))::date;
    v_seq := v_seq + 1;
    seq := v_seq;
    period_start := v_cur;
    period_end := least(v_next - 1, p_end);
    due_date := period_end + 1;
    days := period_end - period_start + 1;
    period_days := v_next - v_cur;
    return next;
    v_i := v_i + 1;
  end loop;
end;
$$;

comment on function private.rental_schedule(date, date, date, public.billing_period) is
  'Períodos de cobrança a partir do início do ciclo; cada parcela vence no dia seguinte ao fim do período (pagamento após o uso).';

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
  if p_first_due <= p_start or p_first_due > (p_start + private.billing_step(p_period))::date then
    raise exception 'O primeiro vencimento deve ficar entre % e % (pagamento ao fim do primeiro período).',
      to_char(p_start + 1, 'DD/MM/YYYY'), to_char((p_start + private.billing_step(p_period))::date, 'DD/MM/YYYY')
      using errcode = '22023';
  end if;
  return query
  select s.seq, s.period_start, s.period_end, s.due_date, s.days, s.period_days,
         round(p_rent * s.days / s.period_days, 2),
         round(coalesce(p_fee, 0) * s.days / s.period_days, 2),
         round(coalesce(p_discount, 0) * s.days / s.period_days, 2),
         round(p_rent * s.days / s.period_days, 2) + round(coalesce(p_fee, 0) * s.days / s.period_days, 2)
           - round(coalesce(p_discount, 0) * s.days / s.period_days, 2)
    from private.rental_schedule(p_start, p_end, private.billing_anchor(p_start, p_first_due, p_period), p_period) s;
end;
$$;

comment on column public.rentals.first_due_date is
  'Primeiro vencimento (pagamento após o uso): no máximo o fim do primeiro período completo. Se for antes, os dias até ele formam um período proporcional que vence nessa data.';
comment on column public.rentals.billing_anchor_date is
  'Início do ciclo de cobrança vigente (início da locação ou o primeiro vencimento; muda no aditamento).';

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
    new.billing_anchor_date := private.billing_anchor(new.start_date, new.first_due_date, new.billing_period);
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
        new.billing_anchor_date := private.billing_anchor(new.start_date, new.first_due_date, new.billing_period);
      end if;
    end if;
  end if;

  -- Pagamento após o uso: o primeiro vencimento fica depois do início e, no máximo, no fim
  -- do primeiro período completo (só no cadastro / antes de começar; depois, o aditamento
  -- pode mudar a periodicidade).
  if tg_op = 'INSERT' or (not v_op and old.status not in ('ativa', 'suspensa')) then
    if new.first_due_date <= new.start_date
       or new.first_due_date > (new.start_date + private.billing_step(new.billing_period))::date then
      raise exception 'O primeiro vencimento deve ficar entre % e % (pagamento ao fim do primeiro período).',
        to_char(new.start_date + 1, 'DD/MM/YYYY'),
        to_char((new.start_date + private.billing_step(new.billing_period))::date, 'DD/MM/YYYY')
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
  update public.rentals set status = 'ativa', status_reason = null, billing_anchor_date = private.billing_anchor(start_date, first_due_date, billing_period) where id = r.id;
  insert into public.rental_vehicles (rental_id, vehicle_id, start_date, odometer_start)
  values (r.id, r.vehicle_id, r.start_date, p_odometer_start);
  perform private.set_vehicle_status(r.vehicle_id, 'locado', p_odometer_start);
  v_count := private.generate_rent_receivables(r.id, r.start_date, private.billing_anchor(r.start_date, r.first_due_date, r.billing_period), r.start_date);
  perform private.log_rental_event(r.id, 'ativada',
    format('Locação ativada. %s parcela(s) gerada(s). Km de entrega: %s.', v_count, private.fmt_int(p_odometer_start)),
    jsonb_build_object('odometer_start', p_odometer_start, 'installments', v_count));
  perform private.rental_op_off();
  return v_count;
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
    -- Período cortado no encerramento: vence no dia seguinte à devolução (sem passar do vencimento original).
    update public.receivables
       set period_end = p_end, days = p_end - period_start + 1, due_date = least(due_date, p_end + 1)
     where id = v_partial.id;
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


-- Parcelas já geradas no modelo antigo (vencimento no início do período) não são alteradas
-- aqui: podem ter sido negociadas à mão. A regra nova vale para as locações ativadas, renovadas
-- ou aditadas daqui em diante.

-- Rascunhos de modelo de contrato: cláusula de vencimentos deixa claro o pagamento após o uso.
update public.contract_templates t
   set clauses = (
     select jsonb_agg(
              case when c ->> 'title' = 'Da periodicidade e dos vencimentos'
                   then jsonb_set(c, '{text}', to_jsonb(
                     'O aluguel é pago ao final de cada período de uso, com periodicidade {{locacao.periodicidade}} e vencimento {{locacao.vencimento}}, sendo o primeiro vencimento em {{locacao.primeiro_vencimento}}, após o primeiro período de uso. Períodos incompletos no início ou no término da locação serão cobrados de forma proporcional aos dias de uso, com vencimento no dia seguinte ao término do respectivo período.'::text))
                   else c end
              order by ord)
       from jsonb_array_elements(t.clauses) with ordinality as e(c, ord)
   )
 where t.published_at is null
   and exists (select 1 from jsonb_array_elements(t.clauses) c where c ->> 'title' = 'Da periodicidade e dos vencimentos');

-- -----------------------------------------------------------------------------
-- Previsto × realizado por período (semana de segunda a domingo, ou mês).
-- Previsto: receita das parcelas que vencem no período; despesas = manutenções realizadas
-- + manutenções previstas (custo estimado) + despesas com competência no período.
-- Realizado: recebimentos e pagamentos de manutenções e despesas feitos no período.
-- -----------------------------------------------------------------------------
create or replace function public.finance_periods(p_from date, p_to date, p_grain text default 'mes', p_vehicle uuid default null)
returns table (
  period_start date,
  period_end date,
  revenue_expected numeric,
  expense_expected numeric,
  result_expected numeric,
  received numeric,
  expense_paid numeric,
  result_realized numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_br();
  v_step interval;
begin
  perform private.require_finance();
  if p_grain not in ('semana', 'mes') then
    raise exception 'Agrupamento inválido (use semana ou mes).' using errcode = '22023';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if p_to - p_from > 1100 then
    raise exception 'O período máximo é de 3 anos.' using errcode = '22023';
  end if;
  v_step := case p_grain when 'semana' then interval '7 days' else interval '1 month' end;

  return query
  with buckets as (
    select greatest(gs::date, p_from) as b_from,
           least((gs + v_step - interval '1 day')::date, p_to) as b_to,
           gs::date as b_start
      from generate_series(date_trunc(case p_grain when 'semana' then 'week' else 'month' end, p_from::timestamp),
                           p_to::timestamp, v_step) gs
  ),
  s as (
    select b.b_start, b.b_from, b.b_to, public.finance_summary(b.b_from, b.b_to, p_vehicle, null, null) as j
      from buckets b
  ),
  f as (
    select s.b_start, s.b_from, s.b_to,
           (s.j #>> '{competence,revenue}')::numeric as rev,
           (s.j #>> '{competence,maintenance}')::numeric
             + (s.j #>> '{competence,expenses}')::numeric
             + coalesce((select sum(p.estimated_amount) from public.planned_maintenances p
                          where p.status = 'prevista' and (p_vehicle is null or p.vehicle_id = p_vehicle)
                            and greatest(p.planned_date, v_today) between s.b_from and s.b_to), 0) as exp_expected,
           (s.j #>> '{cash,received}')::numeric as rec,
           (s.j #>> '{cash,maintenance_paid}')::numeric + (s.j #>> '{cash,expenses_paid}')::numeric as exp_paid
      from s
  )
  select f.b_from, f.b_to, f.rev, f.exp_expected, f.rev - f.exp_expected, f.rec, f.exp_paid, f.rec - f.exp_paid
    from f
   order by f.b_start;
end;
$$;

comment on function public.finance_periods(date, date, text, uuid) is
  'Previsto (receita das parcelas × despesas previstas) e realizado (recebido × pago) por semana ou mês.';

revoke all on function public.finance_periods(date, date, text, uuid) from public, anon;
grant execute on function public.finance_periods(date, date, text, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Logomarca do locador para os e-mails do Auth (convite e redefinição de senha).
-- O bucket `branding` já é público; aqui só se expõe o caminho do arquivo — nenhum
-- outro dado da empresa (o nome de um locador pessoa física é dado pessoal).
-- -----------------------------------------------------------------------------
create or replace function public.brand_logo_path()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select logo_path from public.company_settings where id = 1
$$;

comment on function public.brand_logo_path() is 'Caminho da logomarca no bucket público branding (usada nos e-mails de acesso).';

revoke all on function public.brand_logo_path() from public;
grant execute on function public.brand_logo_path() to anon, authenticated;
