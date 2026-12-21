-- =============================================================================
-- Ajustes pós-implantação (parte 3): parcelas editáveis e excluíveis.
-- Depois de geradas, as parcelas podem ser renegociadas com o motorista:
-- vencimento, valores (aluguel, taxas, desconto) e descrição. Também podem ser
-- excluídas. Toda alteração exige motivo e fica no histórico da locação e na
-- auditoria. O período de referência não muda: ele define a proporcionalidade
-- e a franquia de km (para mudar as condições, use o aditamento).
-- =============================================================================

-- Exclusões também ficam na auditoria (com a linha completa).
drop trigger receivables_audit on public.receivables;
create trigger receivables_audit
  after insert or update or delete on public.receivables
  for each row execute function private.audit_row_change();

-- Valor-base do período cheio que, proporcionalizado (days/period_days), resulta
-- exatamente no valor desejado para a parcela. Cada centavo no valor-base muda o
-- valor proporcional em no máximo um centavo, então sempre há solução exata.
create or replace function private.prorata_base(p_value numeric, p_days integer, p_period_days integer)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  b numeric;
begin
  if p_value is null or p_value <= 0 then
    return 0;
  end if;
  if p_days = p_period_days then
    return round(p_value, 2);
  end if;
  b := round(p_value * p_period_days / p_days, 2);
  while round(b * p_days / p_period_days, 2) < p_value loop
    b := b + 0.01;
  end loop;
  while b > 0 and round(b * p_days / p_period_days, 2) > p_value loop
    b := b - 0.01;
  end loop;
  return b;
end;
$$;

-- -----------------------------------------------------------------------------
-- Edição de parcela
-- p_rent, p_fee e p_discount são os valores DESTA parcela (já proporcionais).
-- -----------------------------------------------------------------------------
create or replace function public.receivable_update(
  p_id uuid,
  p_due_date date,
  p_rent numeric,
  p_fee numeric,
  p_discount numeric,
  p_description text,
  p_reason text
)
returns public.receivables
language plpgsql
security definer
set search_path = ''
as $$
declare
  rc public.receivables := private.lock_receivable(p_id);
  v_reason text := private.required_reason(p_reason, 'o motivo da alteração');
  v_rent numeric := round(coalesce(p_rent, -1), 2);
  v_fee numeric := round(coalesce(p_fee, 0), 2);
  v_discount numeric := round(coalesce(p_discount, 0), 2);
  v_description text := nullif(btrim(p_description), '');
  v_new public.receivables;
  v_changes text[] := '{}';
  v_label text;
begin
  if rc.status = 'cancelado' then
    raise exception 'Parcela cancelada não pode ser editada.' using errcode = 'P0001';
  end if;
  if p_due_date is null then
    raise exception 'Informe o vencimento.' using errcode = '22023';
  end if;
  if p_due_date < coalesce(rc.period_start, rc.due_date) - 366 or p_due_date > private.today_br() + 3660 then
    raise exception 'Vencimento fora do intervalo permitido.' using errcode = '22023';
  end if;
  if v_rent < 0 or v_fee < 0 or v_discount < 0 then
    raise exception 'Os valores não podem ser negativos.' using errcode = '22023';
  end if;
  if v_discount > v_rent + v_fee then
    raise exception 'O desconto não pode passar do aluguel mais as taxas.' using errcode = '22023';
  end if;
  if v_rent + v_fee - v_discount <= 0 then
    raise exception 'O valor da parcela deve ser maior que zero. Para não cobrar a parcela, exclua-a.' using errcode = '22023';
  end if;
  if v_rent + v_fee > 1000000 then
    raise exception 'Valor acima do limite.' using errcode = '22023';
  end if;
  if v_description is not null and char_length(v_description) > 300 then
    raise exception 'A descrição pode ter até 300 caracteres.' using errcode = '22023';
  end if;

  if p_due_date <> rc.due_date then
    v_changes := v_changes || format('vencimento %s → %s', to_char(rc.due_date, 'DD/MM/YYYY'), to_char(p_due_date, 'DD/MM/YYYY'));
  end if;
  if v_rent <> rc.principal_amount then
    v_changes := v_changes || format('aluguel R$ %s → R$ %s', private.fmt_money(rc.principal_amount), private.fmt_money(v_rent));
  end if;
  if v_fee <> rc.fee_amount then
    v_changes := v_changes || format('taxas R$ %s → R$ %s', private.fmt_money(rc.fee_amount), private.fmt_money(v_fee));
  end if;
  if v_discount <> rc.discount_amount then
    v_changes := v_changes || format('desconto R$ %s → R$ %s', private.fmt_money(rc.discount_amount), private.fmt_money(v_discount));
  end if;
  if v_description is distinct from rc.description then
    v_changes := v_changes || 'descrição'::text;
  end if;
  if cardinality(v_changes) = 0 then
    raise exception 'Nenhuma alteração informada.' using errcode = '22023';
  end if;

  update public.receivables
     set due_date = p_due_date,
         description = v_description,
         base_amount = private.prorata_base(v_rent, days, period_days),
         base_fee = private.prorata_base(v_fee, days, period_days),
         base_discount = private.prorata_base(v_discount, days, period_days)
   where id = rc.id;
  -- Recalcula situação e quitação; recusa se o recebido passar do novo valor.
  v_new := private.refresh_receivable(rc.id);

  v_label := private.receivable_label(rc);
  perform private.log_rental_event(rc.rental_id, 'parcela_editada',
    format('%s editada: %s. Motivo: %s', upper(left(v_label, 1)) || substr(v_label, 2), array_to_string(v_changes, '; '), v_reason),
    jsonb_build_object(
      'receivable_id', rc.id,
      'reason', v_reason,
      'before', jsonb_build_object('due_date', rc.due_date, 'rent', rc.principal_amount, 'fee', rc.fee_amount,
                                   'discount', rc.discount_amount, 'description', rc.description),
      'after', jsonb_build_object('due_date', v_new.due_date, 'rent', v_new.principal_amount, 'fee', v_new.fee_amount,
                                  'discount', v_new.discount_amount, 'description', v_new.description)));
  return v_new;
end;
$$;

comment on function public.receivable_update(uuid, date, numeric, numeric, numeric, text, text) is
  'Edita vencimento, valores (desta parcela) e descrição de uma parcela, com motivo. Admin/gerente.';

-- -----------------------------------------------------------------------------
-- Exclusão de parcela
-- Sem recebimentos nem ajustes: a linha é apagada (a auditoria guarda a cópia).
-- Com histórico (recebimentos estornados ou ajustes): é cancelada com o motivo,
-- para os recibos continuarem rastreáveis. Recebimento ativo impede a exclusão.
-- Retorna 'excluida' ou 'cancelada'.
-- -----------------------------------------------------------------------------
create or replace function public.receivable_delete(p_id uuid, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  rc public.receivables := private.lock_receivable(p_id);
  v_reason text := private.required_reason(p_reason, 'o motivo da exclusão');
  v_label text := private.receivable_label(rc);
  v_result text;
begin
  if rc.status = 'cancelado' then
    raise exception 'Esta parcela já está cancelada.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments where receivable_id = rc.id and reversed_at is null) then
    raise exception 'Esta parcela tem recebimento registrado. Estorne o recebimento antes de excluí-la.' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.payments where receivable_id = rc.id)
     or exists (select 1 from public.receivable_adjustments where receivable_id = rc.id) then
    update public.receivables
       set status = 'cancelado', canceled_at = now(), canceled_reason = left('Excluída: ' || v_reason, 300)
     where id = rc.id;
    v_result := 'cancelada';
  else
    delete from public.receivables where id = rc.id;
    v_result := 'excluida';
  end if;

  perform private.log_rental_event(rc.rental_id, 'parcela_excluida',
    format('%s (vencimento %s, R$ %s) excluída. Motivo: %s', upper(left(v_label, 1)) || substr(v_label, 2),
           to_char(rc.due_date, 'DD/MM/YYYY'), private.fmt_money(rc.updated_amount), v_reason),
    jsonb_build_object('receivable_id', rc.id, 'reason', v_reason, 'result', v_result,
                       'installment_number', rc.installment_number, 'kind', rc.kind, 'due_date', rc.due_date,
                       'amount', rc.updated_amount, 'period_start', rc.period_start, 'period_end', rc.period_end));
  return v_result;
end;
$$;

comment on function public.receivable_delete(uuid, text) is
  'Exclui uma parcela sem recebimento ativo (cancela, se houver histórico de recebimentos/ajustes), com motivo. Admin/gerente.';

revoke all on function private.prorata_base(numeric, integer, integer) from public, anon, authenticated;
revoke all on function
  public.receivable_update(uuid, date, numeric, numeric, numeric, text, text),
  public.receivable_delete(uuid, text)
from public, anon;
grant execute on function
  public.receivable_update(uuid, date, numeric, numeric, numeric, text, text),
  public.receivable_delete(uuid, text)
to authenticated;
