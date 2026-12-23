-- Despesa recorrente: o primeiro lançamento (início) pode ser alterado depois de criada.
-- Ao mudar o início, os lançamentos a pagar fora do novo calendário são cancelados e
-- desvinculados da recorrência (para não bloquear datas se o início voltar a ser o antigo)
-- e os que faltam são gerados. Lançamentos pagos não mudam; nenhum lançamento é apagado.
-- A periodicidade continua fixa.

-- A data cai no calendário da recorrência que começa em p_start?
create or replace function private.recurrence_on_schedule(p_start date, p_frequency public.expense_frequency, p_date date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_date >= p_start and case p_frequency
    when 'semanal' then (p_date - p_start) % 7 = 0
    else private.recurrence_date(
           p_start, p_frequency,
           ((extract(year from p_date) - extract(year from p_start)) * 12 + extract(month from p_date) - extract(month from p_start))::integer
         ) = p_date
  end;
$$;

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
  v_paid date;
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
    if r.frequency <> p_frequency then
      raise exception 'A periodicidade não muda. Encerre esta recorrência e crie outra.' using errcode = 'P0001';
    end if;

    if p_start <> r.start_date then
      if p_start < v_today - 90 then
        raise exception 'O primeiro lançamento pode ser no máximo 90 dias antes de hoje. Registre despesas mais antigas como pontuais.' using errcode = '22023';
      end if;
      -- Um lançamento pago dentro do novo calendário, mas fora das novas datas, seria cobrado em dobro.
      select max(e.competence_date) into v_paid
        from public.expenses e
       where e.recurrence_id = p_id and e.status = 'pago' and e.competence_date >= p_start
         and not private.recurrence_on_schedule(p_start, p_frequency, e.competence_date);
      if v_paid is not null then
        raise exception 'Há lançamento pago em % que não cai nas novas datas. Escolha um primeiro lançamento depois de % ou no mesmo dia do calendário atual.',
          to_char(v_paid, 'DD/MM/YYYY'), to_char(v_paid, 'DD/MM/YYYY') using errcode = 'P0001';
      end if;
      update public.expenses e
         set status = 'cancelado', recurrence_id = null,
             cancel_reason = format('Primeiro lançamento da despesa recorrente nº %s alterado de %s para %s.',
                                    r.number, to_char(r.start_date, 'DD/MM/YYYY'), to_char(p_start, 'DD/MM/YYYY'))
       where e.recurrence_id = p_id and e.status = 'pendente'
         and not private.recurrence_on_schedule(p_start, p_frequency, e.competence_date);
    end if;

    update public.expense_recurrences
       set category = p_category, vehicle_id = p_vehicle, description = v_description, amount = round(p_amount, 2),
           start_date = p_start, end_date = p_end, payment_method = p_method, supplier = nullif(btrim(p_supplier), ''),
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

comment on function public.expense_recurrence_save is
  'Cria (p_id nulo) ou altera uma despesa recorrente. Periodicidade fixa; ao mudar o início, refaz os lançamentos a pagar (os pagos não mudam).';
