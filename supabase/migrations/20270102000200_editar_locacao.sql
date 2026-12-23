-- =============================================================================
-- Edição de locação em andamento (23/12/2026)
-- Antes da ativação a locação já era editada livremente. Agora administrador e gerente também
-- editam locações ativas ou suspensas: motorista, início, término, periodicidade, valores,
-- primeiro vencimento, caução, forma de pagamento, franquia de km, multa e juros, políticas,
-- tipo de contrato e observações. O veículo continua mudando por "Trocar veículo" (registra km).
-- Parcelas:
--   - pagas (total ou parcialmente) não mudam; a edição é recusada se uma delas ficar fora do
--     novo período ou no meio de um novo período;
--   - em aberto sem pagamento são refeitas com as novas condições. As que ficariam iguais
--     (mesmo período e mesmos valores da locação) são mantidas, com eventuais renegociações;
--   - as refeitas são excluídas (a auditoria guarda a cópia) ou, se tiverem histórico de
--     recebimento estornado ou ajuste, canceladas com motivo.
-- Toda edição exige motivo e fica no histórico da locação e na auditoria.
-- =============================================================================

-- Períodos de cobrança em torno do início do ciclo: antes dele, períodos inteiros contados para
-- trás (o primeiro cortado no início da locação); a partir dele, períodos inteiros para frente
-- (o último cortado no término). Cada parcela vence no dia seguinte ao fim do período.
-- Para o ciclo do cadastro (início ou primeiro vencimento) dá o mesmo que private.rental_schedule;
-- também vale para ciclos de aditamento, em que há vários períodos antes do início do ciclo.
create or replace function private.rental_schedule_around(p_start date, p_end date, p_anchor date, p_period public.billing_period)
returns table (period_start date, period_end date, due_date date, days integer, period_days integer)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_step interval := private.billing_step(p_period);
  v_k integer := 1;
  v_full_start date;
  v_full_end date;
begin
  if p_end < p_start then
    return;
  end if;

  if p_anchor > p_start then
    loop
      exit when (p_anchor - v_step * v_k)::date <= p_start;
      v_k := v_k + 1;
      if v_k > 400 then
        raise exception 'Cronograma de cobrança inválido.' using errcode = '22023';
      end if;
    end loop;
    while v_k >= 1 loop
      v_full_start := (p_anchor - v_step * v_k)::date;
      v_full_end := (p_anchor - v_step * (v_k - 1))::date - 1;
      if greatest(v_full_start, p_start) <= least(v_full_end, p_end) then
        period_start := greatest(v_full_start, p_start);
        period_end := least(v_full_end, p_end);
        due_date := period_end + 1;
        days := period_end - period_start + 1;
        period_days := v_full_end - v_full_start + 1;
        return next;
      end if;
      v_k := v_k - 1;
    end loop;
  end if;

  v_k := 0;
  loop
    v_full_start := (p_anchor + v_step * v_k)::date;
    exit when v_full_start > p_end;
    v_full_end := (p_anchor + v_step * (v_k + 1))::date - 1;
    if v_full_end >= p_start then
      period_start := greatest(v_full_start, p_start);
      period_end := least(v_full_end, p_end);
      due_date := period_end + 1;
      days := period_end - period_start + 1;
      period_days := v_full_end - v_full_start + 1;
      return next;
    end if;
    v_k := v_k + 1;
    if v_k > 400 then
      raise exception 'Cronograma de cobrança inválido.' using errcode = '22023';
    end if;
  end loop;
end;
$$;

create or replace function private.payment_method_label(p public.payment_method)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p when 'pix' then 'Pix' when 'boleto' then 'Boleto' when 'transferencia' then 'Transferência'
                when 'dinheiro' then 'Dinheiro' when 'cartao' then 'Cartão' when 'outro' then 'Outra'
                else 'não definida' end
$$;

create or replace function private.fmt_percent(p numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p is null then 'não contratado' else replace(to_char(p, 'FM990.00'), '.', ',') || '%' end
$$;

-- -----------------------------------------------------------------------------
-- Núcleo da edição: p_apply = false só calcula (prévia); true grava.
-- p_data: colunas da locação em JSON (as ausentes ficam como estão).
-- -----------------------------------------------------------------------------
create or replace function private.rental_edit_run(p_id uuid, p_data jsonb, p_reason text, p_apply boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals;
  n public.rentals;
  v_reason text;
  v_anchor date;
  v_cycle_changed boolean;
  v_schedule boolean;
  v_values_same boolean;
  v_changes text[] := '{}';
  s record;
  k record;
  v_ps date;
  v_pe date;
  v_skip boolean;
  v_match uuid;
  v_keep uuid[] := '{}';
  v_new jsonb := '[]';
  v_remove jsonb := '[]';
  v_kept_paid integer := 0;
  v_next integer;
  v_created integer := 0;
  v_deleted integer := 0;
  v_canceled integer := 0;
  v_seg public.rental_vehicles;
  v_old_name text;
  v_new_name text;
  v_item jsonb;
begin
  if not private.has_role('admin', 'gerente') then
    raise exception 'Somente administradores e gerentes editam locações em andamento.' using errcode = '42501';
  end if;
  if p_apply then
    r := private.lock_rental(p_id);
  else
    select * into r from public.rentals where id = p_id;
    if not found then
      raise exception 'Locação não encontrada.' using errcode = 'P0002';
    end if;
  end if;
  if r.status not in ('ativa', 'suspensa') then
    raise exception 'Esta edição vale para locações ativas ou suspensas. Antes da ativação, edite o cadastro da locação.' using errcode = 'P0001';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Dados da locação inválidos.' using errcode = '22023';
  end if;

  n := jsonb_populate_record(r, p_data - array['id', 'number', 'status', 'actual_end_date', 'billing_anchor_date', 'status_reason',
                                               'created_at', 'created_by', 'updated_at', 'updated_by']);

  -- Validações com mensagens claras (as restrições da tabela continuam valendo).
  if n.vehicle_id is distinct from r.vehicle_id then
    raise exception 'Para trocar o veículo de uma locação em andamento, use "Trocar veículo" (registra a km de devolução e de entrega).'
      using errcode = 'P0001';
  end if;
  if n.driver_id is null or n.start_date is null or n.expected_end_date is null or n.first_due_date is null
     or n.billing_period is null or n.rent_amount is null then
    raise exception 'Preencha motorista, datas, periodicidade e valor do aluguel.' using errcode = '22023';
  end if;
  if n.expected_end_date <= n.start_date then
    raise exception 'O término deve ser depois do início.' using errcode = '22023';
  end if;
  if n.expected_end_date > n.start_date + interval '5 years' then
    raise exception 'Prazo máximo de 5 anos desde o início.' using errcode = '22023';
  end if;
  if n.start_date is distinct from r.start_date and n.start_date > private.today_br() then
    raise exception 'A locação já está em andamento: o início não pode ser depois de hoje.' using errcode = '22023';
  end if;
  if n.rent_amount <= 0 or n.rent_amount > 1000000 or coalesce(n.fee_amount, -1) < 0 or coalesce(n.discount_amount, -1) < 0
     or coalesce(n.deposit_amount, -1) < 0 then
    raise exception 'Valores inválidos.' using errcode = '22023';
  end if;
  if n.discount_amount > n.rent_amount + n.fee_amount then
    raise exception 'O desconto não pode passar do valor cobrado.' using errcode = '22023';
  end if;
  if (n.km_limit is null) <> (n.excess_km_fee is null) then
    raise exception 'Informe a franquia e o valor do km excedente (ou deixe os dois em branco).' using errcode = '22023';
  end if;

  v_cycle_changed := (n.start_date, n.first_due_date, n.billing_period) is distinct from (r.start_date, r.first_due_date, r.billing_period);
  if v_cycle_changed then
    if n.first_due_date <= n.start_date or n.first_due_date > (n.start_date + private.billing_step(n.billing_period))::date then
      raise exception 'O primeiro vencimento deve ficar entre % e % (pagamento ao fim do primeiro período).',
        to_char(n.start_date + 1, 'DD/MM/YYYY'), to_char((n.start_date + private.billing_step(n.billing_period))::date, 'DD/MM/YYYY')
        using errcode = '22023';
    end if;
    v_anchor := private.billing_anchor(n.start_date, n.first_due_date, n.billing_period);
  else
    v_anchor := r.billing_anchor_date;
  end if;

  if n.start_date is distinct from r.start_date then
    select * into v_seg from public.rental_vehicles where rental_id = r.id order by start_date, created_at limit 1;
    if found and v_seg.end_date is not null and v_seg.end_date < n.start_date then
      raise exception 'O novo início fica depois da troca de veículo de %.', to_char(v_seg.end_date, 'DD/MM/YYYY') using errcode = '22023';
    end if;
  end if;

  -- O que mudou (para o histórico).
  if n.driver_id is distinct from r.driver_id then
    select full_name into v_old_name from public.drivers where id = r.driver_id;
    select full_name into v_new_name from public.drivers where id = n.driver_id;
    if v_new_name is null then
      raise exception 'Motorista não encontrado.' using errcode = '22023';
    end if;
    v_changes := v_changes || format('motorista %s → %s', v_old_name, v_new_name);
  end if;
  if n.start_date is distinct from r.start_date then
    v_changes := v_changes || format('início %s → %s', to_char(r.start_date, 'DD/MM/YYYY'), to_char(n.start_date, 'DD/MM/YYYY'));
  end if;
  if n.expected_end_date is distinct from r.expected_end_date then
    v_changes := v_changes || format('término %s → %s', to_char(r.expected_end_date, 'DD/MM/YYYY'), to_char(n.expected_end_date, 'DD/MM/YYYY'));
  end if;
  if n.billing_period is distinct from r.billing_period then
    v_changes := v_changes || format('periodicidade %s → %s', r.billing_period, n.billing_period);
  end if;
  if n.rent_amount is distinct from r.rent_amount then
    v_changes := v_changes || format('aluguel R$ %s → R$ %s', private.fmt_money(r.rent_amount), private.fmt_money(n.rent_amount));
  end if;
  if n.fee_amount is distinct from r.fee_amount then
    v_changes := v_changes || format('taxas R$ %s → R$ %s', private.fmt_money(r.fee_amount), private.fmt_money(n.fee_amount));
  end if;
  if n.fee_description is distinct from r.fee_description then
    v_changes := v_changes || 'descrição das taxas'::text;
  end if;
  if n.discount_amount is distinct from r.discount_amount then
    v_changes := v_changes || format('desconto R$ %s → R$ %s', private.fmt_money(r.discount_amount), private.fmt_money(n.discount_amount));
  end if;
  if n.first_due_date is distinct from r.first_due_date then
    v_changes := v_changes || format('primeiro vencimento %s → %s', to_char(r.first_due_date, 'DD/MM/YYYY'), to_char(n.first_due_date, 'DD/MM/YYYY'));
  end if;
  if n.deposit_amount is distinct from r.deposit_amount then
    v_changes := v_changes || format('caução R$ %s → R$ %s', private.fmt_money(r.deposit_amount), private.fmt_money(n.deposit_amount));
  end if;
  if n.payment_method is distinct from r.payment_method then
    v_changes := v_changes || format('forma de pagamento %s → %s', private.payment_method_label(r.payment_method), private.payment_method_label(n.payment_method));
  end if;
  if n.km_limit is distinct from r.km_limit or n.excess_km_fee is distinct from r.excess_km_fee then
    v_changes := v_changes || format('franquia de km %s → %s',
      coalesce(private.fmt_int(r.km_limit) || ' km (R$ ' || private.fmt_money(r.excess_km_fee) || '/km excedente)', 'sem limite'),
      coalesce(private.fmt_int(n.km_limit) || ' km (R$ ' || private.fmt_money(n.excess_km_fee) || '/km excedente)', 'sem limite'));
  end if;
  if n.late_fine_percent is distinct from r.late_fine_percent then
    v_changes := v_changes || format('multa por atraso %s → %s', private.fmt_percent(r.late_fine_percent), private.fmt_percent(n.late_fine_percent));
  end if;
  if n.late_interest_percent is distinct from r.late_interest_percent then
    v_changes := v_changes || format('juros de mora %s → %s ao mês', private.fmt_percent(r.late_interest_percent), private.fmt_percent(n.late_interest_percent));
  end if;
  if n.maintenance_policy is distinct from r.maintenance_policy then
    v_changes := v_changes || 'política de manutenção'::text;
  end if;
  if n.fuel_policy is distinct from r.fuel_policy then
    v_changes := v_changes || 'política de combustível'::text;
  end if;
  if n.insurance_terms is distinct from r.insurance_terms then
    v_changes := v_changes || 'condições de seguro'::text;
  end if;
  if n.contract_kind is distinct from r.contract_kind then
    v_changes := v_changes || format('modelo de contrato %s → %s',
      case r.contract_kind when 'locacao_compra' then 'locação + compra' else 'locação' end,
      case n.contract_kind when 'locacao_compra' then 'locação + compra' else 'locação' end);
  end if;
  if n.notes is distinct from r.notes then
    v_changes := v_changes || 'observações'::text;
  end if;
  if n.allow_concurrent is distinct from r.allow_concurrent then
    v_changes := v_changes || case when n.allow_concurrent then 'locação simultânea autorizada' else 'locação simultânea desautorizada' end;
  end if;

  if p_apply then
    if cardinality(v_changes) = 0 then
      raise exception 'Nenhuma alteração informada.' using errcode = '22023';
    end if;
    v_reason := private.required_reason(p_reason, 'o motivo da alteração');
  end if;

  if n.driver_id is distinct from r.driver_id and exists (
       select 1 from public.payments p join public.receivables rc on rc.id = p.receivable_id
        where rc.rental_id = r.id and p.reversed_at is null) then
    raise exception 'Há recebimentos registrados nesta locação em nome do motorista atual. Estorne-os antes de trocar o motorista, ou encerre esta locação e cadastre outra.'
      using errcode = 'P0001';
  end if;

  -- Parcelas.
  v_schedule := (n.start_date, n.expected_end_date, n.billing_period, n.rent_amount, n.fee_amount, n.discount_amount, n.first_due_date)
                is distinct from
                (r.start_date, r.expected_end_date, r.billing_period, r.rent_amount, r.fee_amount, r.discount_amount, r.first_due_date);
  v_values_same := (n.billing_period, n.rent_amount, n.fee_amount, n.discount_amount)
                   is not distinct from (r.billing_period, r.rent_amount, r.fee_amount, r.discount_amount);

  if v_schedule then
    select count(*) into v_kept_paid from public.receivables
     where rental_id = r.id and kind = 'aluguel' and status in ('pago', 'parcialmente_pago');

    select * into k from public.receivables
     where rental_id = r.id and kind = 'aluguel' and status in ('pago', 'parcialmente_pago')
       and (period_start < n.start_date or period_end > n.expected_end_date)
     order by period_start limit 1;
    if found then
      raise exception 'A parcela %ª (período de % a %) já tem pagamento e ficaria fora do novo período da locação. Estorne o pagamento ou escolha outras datas.',
        k.installment_number, to_char(k.period_start, 'DD/MM/YYYY'), to_char(k.period_end, 'DD/MM/YYYY') using errcode = 'P0001';
    end if;

    for s in select * from private.rental_schedule_around(n.start_date, n.expected_end_date, v_anchor, n.billing_period) loop
      v_ps := s.period_start;
      v_pe := s.period_end;
      v_skip := false;
      -- Desconta os dias já cobertos por parcelas pagas.
      for k in
        select installment_number, period_start, period_end from public.receivables
         where rental_id = r.id and kind = 'aluguel' and status in ('pago', 'parcialmente_pago')
           and period_start <= s.period_end and period_end >= s.period_start
         order by period_start
      loop
        if k.period_start <= v_ps and k.period_end >= v_pe then
          v_skip := true;
        elsif k.period_start <= v_ps then
          v_ps := k.period_end + 1;
        elsif k.period_end >= v_pe then
          v_pe := k.period_start - 1;
        else
          raise exception 'A parcela %ª, já paga (% a %), ficaria no meio de um novo período de cobrança. Mantenha o ciclo atual ou ajuste a parcela no financeiro.',
            k.installment_number, to_char(k.period_start, 'DD/MM/YYYY'), to_char(k.period_end, 'DD/MM/YYYY') using errcode = 'P0001';
        end if;
        exit when v_skip or v_ps > v_pe;
      end loop;
      continue when v_skip or v_ps > v_pe;

      -- Parcela em aberto que ficaria igual: é mantida (com eventual renegociação).
      if v_values_same then
        select id into v_match from public.receivables
         where rental_id = r.id and kind = 'aluguel' and status = 'em_aberto' and amount_paid = 0
           and period_start = v_ps and period_end = v_pe and period_days = s.period_days and not (id = any (v_keep))
         limit 1;
        if found then
          v_keep := v_keep || v_match;
          continue;
        end if;
      end if;

      v_new := v_new || jsonb_build_object(
        'period_start', v_ps, 'period_end', v_pe,
        'due_date', case when v_pe = s.period_end then s.due_date else v_pe + 1 end,
        'days', v_pe - v_ps + 1, 'period_days', s.period_days,
        'total', round(n.rent_amount * (v_pe - v_ps + 1) / s.period_days, 2) + round(n.fee_amount * (v_pe - v_ps + 1) / s.period_days, 2)
                 - round(n.discount_amount * (v_pe - v_ps + 1) / s.period_days, 2));
    end loop;

    select coalesce(jsonb_agg(jsonb_build_object(
             'id', rc.id, 'installment_number', rc.installment_number, 'period_start', rc.period_start, 'period_end', rc.period_end,
             'due_date', rc.due_date, 'total', rc.updated_amount,
             'history', exists (select 1 from public.payments p where p.receivable_id = rc.id)
                        or exists (select 1 from public.receivable_adjustments a where a.receivable_id = rc.id))
             order by rc.period_start), '[]')
      into v_remove
      from public.receivables rc
     where rc.rental_id = r.id and rc.kind = 'aluguel' and rc.status = 'em_aberto' and rc.amount_paid = 0
       and not (rc.id = any (v_keep));
  end if;

  if p_apply then
    perform private.rental_op_on();

    for v_item in select * from jsonb_array_elements(v_remove) loop
      if (v_item ->> 'history')::boolean then
        update public.receivables
           set status = 'cancelado', canceled_at = now(), canceled_reason = 'Refeita na edição da locação.'
         where id = (v_item ->> 'id')::uuid;
        v_canceled := v_canceled + 1;
      else
        delete from public.receivables where id = (v_item ->> 'id')::uuid;
        v_deleted := v_deleted + 1;
      end if;
    end loop;

    if n.driver_id is distinct from r.driver_id then
      update public.receivables set driver_id = n.driver_id where rental_id = r.id and status <> 'cancelado';
    end if;
    if n.start_date is distinct from r.start_date and v_seg.id is not null then
      update public.rental_vehicles set start_date = n.start_date where id = v_seg.id;
    end if;

    update public.rentals
       set driver_id = n.driver_id, start_date = n.start_date, expected_end_date = n.expected_end_date,
           billing_period = n.billing_period, rent_amount = n.rent_amount, fee_amount = n.fee_amount,
           fee_description = n.fee_description, discount_amount = n.discount_amount, first_due_date = n.first_due_date,
           billing_anchor_date = v_anchor, deposit_amount = n.deposit_amount, payment_method = n.payment_method,
           km_limit = n.km_limit, excess_km_fee = n.excess_km_fee, late_fine_percent = n.late_fine_percent,
           late_interest_percent = n.late_interest_percent, maintenance_policy = n.maintenance_policy,
           fuel_policy = n.fuel_policy, insurance_terms = n.insurance_terms, contract_kind = n.contract_kind,
           notes = n.notes, allow_concurrent = n.allow_concurrent
     where id = r.id;

    if jsonb_array_length(v_new) > 0 then
      select coalesce(max(installment_number), 0) into v_next from public.receivables where rental_id = r.id and kind = 'aluguel';
      insert into public.receivables (
        rental_id, driver_id, vehicle_id, kind, installment_number, period_start, period_end, days, period_days,
        due_date, base_amount, base_fee, base_discount
      )
      select r.id, n.driver_id, r.vehicle_id, 'aluguel', v_next + row_number() over (order by x.period_start),
             x.period_start, x.period_end, x.days, x.period_days, x.due_date, n.rent_amount, n.fee_amount, n.discount_amount
        from jsonb_to_recordset(v_new) as x (period_start date, period_end date, due_date date, days integer, period_days integer);
      get diagnostics v_created = row_count;
    end if;

    perform private.log_rental_event(r.id, 'editada',
      format('Locação editada: %s.%s Motivo: %s', array_to_string(v_changes, '; '),
             case when v_schedule
                  then format(' Parcelas: %s com pagamento mantida(s), %s em aberto mantida(s), %s refeita(s), %s nova(s).',
                              v_kept_paid, cardinality(v_keep), v_deleted + v_canceled, v_created)
                  else '' end,
             v_reason),
      jsonb_build_object(
        'reason', v_reason,
        'changes', to_jsonb(v_changes),
        'removed', v_remove,
        'created', v_new,
        'before', to_jsonb(r) - array['created_at', 'updated_at', 'created_by', 'updated_by'],
        'after', jsonb_build_object('driver_id', n.driver_id, 'start_date', n.start_date, 'expected_end_date', n.expected_end_date,
                                    'billing_period', n.billing_period, 'rent_amount', n.rent_amount, 'fee_amount', n.fee_amount,
                                    'discount_amount', n.discount_amount, 'first_due_date', n.first_due_date,
                                    'billing_anchor_date', v_anchor, 'deposit_amount', n.deposit_amount,
                                    'km_limit', n.km_limit, 'excess_km_fee', n.excess_km_fee,
                                    'late_fine_percent', n.late_fine_percent, 'late_interest_percent', n.late_interest_percent,
                                    'contract_kind', n.contract_kind)));
    perform private.rental_op_off();
  end if;

  return jsonb_build_object(
    'changes', to_jsonb(v_changes),
    'schedule_changed', v_schedule,
    'kept_paid', v_kept_paid,
    'kept_open', cardinality(v_keep),
    'removed', v_remove,
    'removed_total', (select coalesce(sum((e ->> 'total')::numeric), 0) from jsonb_array_elements(v_remove) e),
    'created', v_new,
    'created_total', (select coalesce(sum((e ->> 'total')::numeric), 0) from jsonb_array_elements(v_new) e),
    'deleted', v_deleted,
    'canceled', v_canceled);
end;
$$;

create or replace function public.rental_edit(p_id uuid, p_data jsonb, p_reason text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.rental_edit_run(p_id, p_data, p_reason, true)
$$;
comment on function public.rental_edit(uuid, jsonb, text) is
  'Edita uma locação ativa ou suspensa (admin/gerente, com motivo): parcelas pagas mantidas, em aberto refeitas com as novas condições.';

create or replace function public.rental_edit_preview(p_id uuid, p_data jsonb)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select private.rental_edit_run(p_id, p_data, null, false)
$$;
comment on function public.rental_edit_preview(uuid, jsonb) is
  'Prévia da edição de locação em andamento: o que muda e quais parcelas são mantidas, refeitas e criadas. Não grava.';

revoke all on function private.rental_schedule_around(date, date, date, public.billing_period) from public, anon, authenticated;
revoke all on function private.payment_method_label(public.payment_method) from public, anon, authenticated;
revoke all on function private.fmt_percent(numeric) from public, anon, authenticated;
revoke all on function private.rental_edit_run(uuid, jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.rental_edit(uuid, jsonb, text), public.rental_edit_preview(uuid, jsonb) from public, anon;
grant execute on function public.rental_edit(uuid, jsonb, text), public.rental_edit_preview(uuid, jsonb) to authenticated;
