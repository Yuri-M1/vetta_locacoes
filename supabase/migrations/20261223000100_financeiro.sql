-- =============================================================================
-- Vetta Locações — Fase 4: financeiro e manutenção
--   * Recebimentos (pagamentos parciais/integrais/antecipados), ajustes (desconto,
--     juros, multa) e estornos sobre as parcelas (contas a receber).
--   * Juros e multa por atraso quando previstos na locação.
--   * Manutenções dos veículos (com arquivos) e alertas preventivos.
--   * Outras despesas operacionais (contas a pagar).
--   * Caução com controle independente do aluguel.
--   * Resumos por competência e por caixa calculados no banco.
-- Nada financeiro é apagado: pagamentos, ajustes e movimentos de caução são estornados;
-- manutenções e despesas são canceladas com motivo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.adjustment_kind as enum ('desconto', 'juros', 'multa');
create type public.payable_status as enum ('pendente', 'pago', 'cancelado');
create type public.expense_category as enum (
  'seguro', 'ipva', 'licenciamento', 'rastreador', 'administracao', 'despesas_administrativas', 'outras'
);
create type public.deposit_movement_kind as enum ('recebimento', 'desconto', 'devolucao');
create type public.maintenance_file_kind as enum ('foto', 'nota_fiscal', 'comprovante');
create type public.finance_file_kind as enum ('comprovante', 'nota_fiscal', 'boleto', 'outro');

alter type public.rental_event_kind add value if not exists 'pagamento';
alter type public.rental_event_kind add value if not exists 'estorno';
alter type public.rental_event_kind add value if not exists 'ajuste';
alter type public.rental_event_kind add value if not exists 'caucao';

-- -----------------------------------------------------------------------------
-- Auxiliares
-- -----------------------------------------------------------------------------
-- Valor em reais no padrão brasileiro (1.234,56), para textos do histórico.
create or replace function private.fmt_money(p_value numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(to_char(p_value, 'FM999,999,999,990.00'), ',.', '.,');
$$;

create or replace function private.require_finance()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin', 'gerente') then
    raise exception 'Apenas administradores e gerentes acessam e registram operações financeiras.' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.required_reason(p_reason text, p_label text default 'o motivo')
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'Informe %.', p_label using errcode = '22023';
  end if;
  return left(btrim(p_reason), 300);
end;
$$;

-- -----------------------------------------------------------------------------
-- Locações: juros e multa por atraso (quando contratados)
-- -----------------------------------------------------------------------------
alter table public.rentals
  add column late_fine_percent numeric(5, 2) check (late_fine_percent is null or (late_fine_percent > 0 and late_fine_percent <= 20)),
  add column late_interest_percent numeric(5, 2) check (late_interest_percent is null or (late_interest_percent > 0 and late_interest_percent <= 10));

comment on column public.rentals.late_fine_percent is 'Multa por atraso (% sobre o saldo devido), quando prevista no contrato.';
comment on column public.rentals.late_interest_percent is 'Juros de mora (% ao mês, pro rata dia), quando previstos no contrato.';

create or replace function private.guard_rental_late_terms()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('vetta.rental_operation', true), '') <> 'on'
     and old.status in ('ativa', 'suspensa', 'encerrada', 'cancelada')
     and (new.late_fine_percent, new.late_interest_percent) is distinct from (old.late_fine_percent, old.late_interest_percent) then
    raise exception 'Juros e multa contratados não mudam depois da ativação.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger rentals_guard_late_terms
  before update on public.rentals
  for each row execute function private.guard_rental_late_terms();

-- -----------------------------------------------------------------------------
-- Contas a receber: valor atualizado, saldo e data de quitação
-- -----------------------------------------------------------------------------
alter table public.receivables
  add column updated_amount numeric(14, 2) generated always as (
    round(base_amount * days / period_days, 2) + round(base_fee * days / period_days, 2)
    - round(base_discount * days / period_days, 2) + surcharge_amount - extra_discount
  ) stored,
  add column balance_amount numeric(14, 2) generated always as (
    round(base_amount * days / period_days, 2) + round(base_fee * days / period_days, 2)
    - round(base_discount * days / period_days, 2) + surcharge_amount - extra_discount - amount_paid
  ) stored,
  add column paid_at date;

comment on column public.receivables.updated_amount is 'Valor original + juros/multa - descontos concedidos.';
comment on column public.receivables.balance_amount is 'Saldo a receber (valor atualizado - pago).';
comment on column public.receivables.paid_at is 'Data em que a parcela ficou quitada.';


-- Situação sempre derivada dos valores (exceto cancelada, que é definitiva).
create or replace function private.receivable_derive_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_due numeric;
begin
  if new.status = 'cancelado' or (tg_op = 'UPDATE' and old.status = 'cancelado') then
    new.status := 'cancelado';
    return new;
  end if;
  v_due := round(new.base_amount * new.days / new.period_days, 2) + round(new.base_fee * new.days / new.period_days, 2)
         - round(new.base_discount * new.days / new.period_days, 2) + new.surcharge_amount - new.extra_discount;
  new.status := case
    when new.amount_paid >= v_due then 'pago'::public.receivable_status
    when new.amount_paid > 0 then 'parcialmente_pago'::public.receivable_status
    else 'em_aberto'::public.receivable_status
  end;
  if new.status <> 'pago' then
    new.paid_at := null;
  end if;
  return new;
end;
$$;

create trigger receivables_derive_status
  before insert or update on public.receivables
  for each row execute function private.receivable_derive_status();

-- -----------------------------------------------------------------------------
-- Recebimentos
-- -----------------------------------------------------------------------------
create table public.payments (
  id              uuid primary key default gen_random_uuid(),
  receipt_number  bigint generated always as identity (start with 1) unique,
  receivable_id   uuid not null references public.receivables (id) on delete restrict,
  rental_id       uuid not null references public.rentals (id) on delete restrict,
  driver_id       uuid not null references public.drivers (id) on delete restrict,
  vehicle_id      uuid not null references public.vehicles (id) on delete restrict,
  paid_on         date not null,
  amount          numeric(14, 2) not null check (amount > 0),
  method          public.payment_method not null,
  reference       text check (reference is null or char_length(reference) <= 120),
  notes           text check (notes is null or char_length(notes) <= 500),
  reversed_at     timestamptz,
  reversed_by     uuid references public.profiles (id) on delete set null,
  reversal_reason text check (reversal_reason is null or char_length(reversal_reason) <= 300),
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint payments_reversal_check check ((reversed_at is null) = (reversal_reason is null))
);

comment on table public.payments is 'Dinheiro efetivamente recebido. Gravado apenas pelas RPCs receivable_pay / payment_reverse.';

create index payments_receivable_idx on public.payments (receivable_id);
create index payments_paid_on_idx on public.payments (paid_on) where reversed_at is null;
create index payments_rental_idx on public.payments (rental_id);
create index payments_vehicle_idx on public.payments (vehicle_id, paid_on);
create index payments_driver_idx on public.payments (driver_id, paid_on);

create table public.receivable_adjustments (
  id              uuid primary key default gen_random_uuid(),
  receivable_id   uuid not null references public.receivables (id) on delete restrict,
  kind            public.adjustment_kind not null,
  amount          numeric(14, 2) not null check (amount > 0),
  reason          text not null check (char_length(btrim(reason)) between 3 and 300),
  adjusted_on     date not null,
  payment_id      uuid references public.payments (id) on delete restrict,
  reversed_at     timestamptz,
  reversed_by     uuid references public.profiles (id) on delete set null,
  reversal_reason text check (reversal_reason is null or char_length(reversal_reason) <= 300),
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint receivable_adjustments_reversal_check check ((reversed_at is null) = (reversal_reason is null))
);

comment on table public.receivable_adjustments is 'Descontos concedidos, juros e multas de cada parcela. Gravado apenas por RPC.';

create index receivable_adjustments_receivable_idx on public.receivable_adjustments (receivable_id);
create index receivable_adjustments_payment_idx on public.receivable_adjustments (payment_id) where payment_id is not null;

create trigger payments_set_updated_at before update on public.payments
  for each row execute function private.set_updated_at();
create trigger receivable_adjustments_set_updated_at before update on public.receivable_adjustments
  for each row execute function private.set_updated_at();
create trigger payments_audit after insert or update on public.payments
  for each row execute function private.audit_row_change();
create trigger receivable_adjustments_audit after insert or update on public.receivable_adjustments
  for each row execute function private.audit_row_change();

-- Recalcula pago, juros/multa, descontos e quitação a partir dos lançamentos ativos.
create or replace function private.refresh_receivable(p_id uuid)
returns public.receivables
language plpgsql
security definer
set search_path = ''
as $$
declare
  rc public.receivables;
begin
  update public.receivables r
     set amount_paid = coalesce((select sum(p.amount) from public.payments p
                                  where p.receivable_id = r.id and p.reversed_at is null), 0),
         surcharge_amount = coalesce((select sum(a.amount) from public.receivable_adjustments a
                                       where a.receivable_id = r.id and a.reversed_at is null and a.kind in ('juros', 'multa')), 0),
         extra_discount = coalesce((select sum(a.amount) from public.receivable_adjustments a
                                     where a.receivable_id = r.id and a.reversed_at is null and a.kind = 'desconto'), 0),
         paid_at = greatest(
           (select max(p.paid_on) from public.payments p where p.receivable_id = r.id and p.reversed_at is null),
           (select max(a.adjusted_on) from public.receivable_adjustments a
             where a.receivable_id = r.id and a.reversed_at is null and a.kind = 'desconto')
         )
   where r.id = p_id
  returning * into rc;

  if rc.status <> 'cancelado' and rc.balance_amount < 0 then
    raise exception 'O lançamento deixaria a parcela com saldo negativo (valor atualizado R$ %, total recebido R$ %).',
      private.fmt_money(rc.updated_amount), private.fmt_money(rc.amount_paid) using errcode = '23514';
  end if;
  return rc;
end;
$$;

create or replace function private.lock_receivable(p_id uuid)
returns public.receivables
language plpgsql
security definer
set search_path = ''
as $$
declare
  rc public.receivables;
begin
  perform private.require_finance();
  select * into rc from public.receivables where id = p_id for update;
  if not found then
    raise exception 'Parcela não encontrada.' using errcode = 'P0002';
  end if;
  return rc;
end;
$$;

create or replace function private.receivable_label(rc public.receivables)
returns text
language sql
immutable
set search_path = ''
as $$
  select case rc.kind when 'aluguel' then 'parcela ' || rc.installment_number else 'km excedente' end;
$$;

-- Sugestão de juros e multa por atraso, conforme a locação (o usuário pode ajustar).
create or replace function public.receivable_late_charges(p_receivable uuid, p_paid_on date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rc public.receivables;
  r public.rentals;
  v_days integer;
  v_base numeric;
  v_fine numeric := 0;
  v_interest numeric := 0;
  v_fine_reg numeric;
  v_int_reg numeric;
  v_grace integer;
begin
  perform private.require_finance();
  select * into rc from public.receivables where id = p_receivable;
  if not found then
    raise exception 'Parcela não encontrada.' using errcode = 'P0002';
  end if;
  select * into r from public.rentals where id = rc.rental_id;
  v_days := greatest(0, coalesce(p_paid_on, private.today_br()) - rc.due_date);
  -- Tolerância (Configurações > Empresa): dentro dela não há multa nem juros; depois, contam desde o vencimento.
  select coalesce(grace_days, 0) into v_grace from public.company_settings where id = 1;
  v_grace := coalesce(v_grace, 0);
  v_base := greatest(0, rc.original_amount - rc.extra_discount - rc.amount_paid);
  select coalesce(sum(amount) filter (where kind = 'multa'), 0), coalesce(sum(amount) filter (where kind = 'juros'), 0)
    into v_fine_reg, v_int_reg
    from public.receivable_adjustments where receivable_id = rc.id and reversed_at is null;
  if v_days > v_grace and rc.status in ('em_aberto', 'parcialmente_pago') then
    if r.late_fine_percent is not null then
      v_fine := greatest(0, round(v_base * r.late_fine_percent / 100, 2) - v_fine_reg);
    end if;
    if r.late_interest_percent is not null then
      v_interest := greatest(0, round(v_base * r.late_interest_percent / 100 / 30 * v_days, 2) - v_int_reg);
    end if;
  end if;
  return jsonb_build_object(
    'days_late', v_days,
    'grace_days', v_grace,
    'fine', v_fine,
    'interest', v_interest,
    'fine_percent', r.late_fine_percent,
    'interest_percent', r.late_interest_percent,
    'contracted', r.late_fine_percent is not null or r.late_interest_percent is not null,
    'balance', rc.balance_amount
  );
end;
$$;

create or replace function public.receivable_pay(
  p_receivable uuid,
  p_paid_on date,
  p_amount numeric,
  p_method public.payment_method,
  p_reference text default null,
  p_notes text default null,
  p_fine numeric default 0,
  p_interest numeric default 0,
  p_discount numeric default 0,
  p_discount_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  rc public.receivables := private.lock_receivable(p_receivable);
  v_payment uuid;
  v_number bigint;
begin
  if rc.status = 'cancelado' then
    raise exception 'Parcela cancelada não recebe pagamento.' using errcode = 'P0001';
  end if;
  if rc.status = 'pago' then
    raise exception 'Esta parcela já está quitada.' using errcode = 'P0001';
  end if;
  if p_paid_on is null or p_paid_on > private.today_br() or p_paid_on < date '2020-01-01' then
    raise exception 'Informe uma data de pagamento válida (não pode ser futura).' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Informe o valor recebido.' using errcode = '22023';
  end if;
  if p_method is null then
    raise exception 'Informe a forma de pagamento.' using errcode = '22023';
  end if;
  if coalesce(p_fine, 0) < 0 or coalesce(p_interest, 0) < 0 or coalesce(p_discount, 0) < 0 then
    raise exception 'Juros, multa e desconto não podem ser negativos.' using errcode = '22023';
  end if;
  -- Mensagem clara antes de gravar; refresh_receivable mantém a garantia final.
  if round(p_amount, 2) > rc.balance_amount + round(coalesce(p_fine, 0), 2) + round(coalesce(p_interest, 0), 2) - round(coalesce(p_discount, 0), 2) then
    raise exception 'O valor recebido (R$ %) ultrapassa o saldo da parcela (R$ %, considerando juros, multa e desconto informados).',
      private.fmt_money(round(p_amount, 2)),
      private.fmt_money(rc.balance_amount + round(coalesce(p_fine, 0), 2) + round(coalesce(p_interest, 0), 2) - round(coalesce(p_discount, 0), 2))
      using errcode = '23514';
  end if;

  insert into public.payments (receivable_id, rental_id, driver_id, vehicle_id, paid_on, amount, method, reference, notes)
  values (rc.id, rc.rental_id, rc.driver_id, rc.vehicle_id, p_paid_on, round(p_amount, 2), p_method,
          nullif(btrim(p_reference), ''), nullif(btrim(p_notes), ''))
  returning id, receipt_number into v_payment, v_number;

  if coalesce(p_fine, 0) > 0 then
    insert into public.receivable_adjustments (receivable_id, kind, amount, reason, adjusted_on, payment_id)
    values (rc.id, 'multa', round(p_fine, 2), format('Multa por atraso (recibo nº %s).', v_number), p_paid_on, v_payment);
  end if;
  if coalesce(p_interest, 0) > 0 then
    insert into public.receivable_adjustments (receivable_id, kind, amount, reason, adjusted_on, payment_id)
    values (rc.id, 'juros', round(p_interest, 2), format('Juros de mora (recibo nº %s).', v_number), p_paid_on, v_payment);
  end if;
  if coalesce(p_discount, 0) > 0 then
    insert into public.receivable_adjustments (receivable_id, kind, amount, reason, adjusted_on, payment_id)
    values (rc.id, 'desconto', round(p_discount, 2), private.required_reason(p_discount_reason, 'o motivo do desconto'), p_paid_on, v_payment);
  end if;

  rc := private.refresh_receivable(rc.id);

  perform private.log_rental_event(rc.rental_id, 'pagamento',
    format('Recebimento nº %s: R$ %s (%s, vencimento %s)%s.', v_number, private.fmt_money(round(p_amount, 2)),
           private.receivable_label(rc), to_char(rc.due_date, 'DD/MM/YYYY'),
           case when rc.status = 'pago' then ' — quitada' else ' — saldo R$ ' || private.fmt_money(rc.balance_amount) end),
    jsonb_build_object('payment_id', v_payment, 'receivable_id', rc.id));
  return v_payment;
end;
$$;

create or replace function public.receivable_adjust(
  p_receivable uuid,
  p_kind public.adjustment_kind,
  p_amount numeric,
  p_reason text,
  p_date date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  rc public.receivables := private.lock_receivable(p_receivable);
  v_id uuid;
  v_date date := coalesce(p_date, private.today_br());
begin
  if rc.status = 'cancelado' then
    raise exception 'Parcela cancelada não pode ser ajustada.' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Informe o valor do ajuste.' using errcode = '22023';
  end if;
  if v_date > private.today_br() then
    raise exception 'A data do ajuste não pode ser futura.' using errcode = '22023';
  end if;
  insert into public.receivable_adjustments (receivable_id, kind, amount, reason, adjusted_on)
  values (rc.id, p_kind, round(p_amount, 2), private.required_reason(p_reason), v_date)
  returning id into v_id;
  rc := private.refresh_receivable(rc.id);
  perform private.log_rental_event(rc.rental_id, 'ajuste',
    format('%s de R$ %s na %s: %s', initcap(p_kind::text), private.fmt_money(round(p_amount, 2)),
           private.receivable_label(rc), btrim(p_reason)),
    jsonb_build_object('adjustment_id', v_id, 'receivable_id', rc.id));
  return v_id;
end;
$$;

create or replace function public.payment_reverse(p_payment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  rc public.receivables;
  v_reason text;
begin
  perform private.require_finance();
  v_reason := private.required_reason(p_reason, 'o motivo do estorno');
  select * into p from public.payments where id = p_payment;
  if not found then
    raise exception 'Recebimento não encontrado.' using errcode = 'P0002';
  end if;
  rc := private.lock_receivable(p.receivable_id);
  select * into p from public.payments where id = p_payment for update;
  if p.reversed_at is not null then
    raise exception 'Este recebimento já foi estornado.' using errcode = 'P0001';
  end if;
  update public.payments set reversed_at = now(), reversed_by = auth.uid(), reversal_reason = v_reason where id = p.id;
  update public.receivable_adjustments
     set reversed_at = now(), reversed_by = auth.uid(), reversal_reason = format('Estorno do recebimento nº %s.', p.receipt_number)
   where payment_id = p.id and reversed_at is null;
  rc := private.refresh_receivable(rc.id);
  perform private.log_rental_event(rc.rental_id, 'estorno',
    format('Estorno do recebimento nº %s (R$ %s, %s): %s', p.receipt_number, private.fmt_money(p.amount),
           private.receivable_label(rc), v_reason),
    jsonb_build_object('payment_id', p.id, 'receivable_id', rc.id));
end;
$$;

create or replace function public.adjustment_reverse(p_adjustment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.receivable_adjustments;
  rc public.receivables;
  v_reason text;
begin
  perform private.require_finance();
  v_reason := private.required_reason(p_reason, 'o motivo do estorno');
  select * into a from public.receivable_adjustments where id = p_adjustment;
  if not found then
    raise exception 'Ajuste não encontrado.' using errcode = 'P0002';
  end if;
  rc := private.lock_receivable(a.receivable_id);
  select * into a from public.receivable_adjustments where id = p_adjustment for update;
  if a.reversed_at is not null then
    raise exception 'Este ajuste já foi estornado.' using errcode = 'P0001';
  end if;
  update public.receivable_adjustments set reversed_at = now(), reversed_by = auth.uid(), reversal_reason = v_reason where id = a.id;
  rc := private.refresh_receivable(rc.id);
  perform private.log_rental_event(rc.rental_id, 'estorno',
    format('Estorno de %s de R$ %s (%s): %s', a.kind, private.fmt_money(a.amount), private.receivable_label(rc), v_reason),
    jsonb_build_object('adjustment_id', a.id, 'receivable_id', rc.id));
end;
$$;

-- -----------------------------------------------------------------------------
-- Caução (controle independente do aluguel; nunca é receita de aluguel)
-- -----------------------------------------------------------------------------
create table public.deposit_movements (
  id              uuid primary key default gen_random_uuid(),
  rental_id       uuid not null references public.rentals (id) on delete restrict,
  kind            public.deposit_movement_kind not null,
  amount          numeric(14, 2) not null check (amount > 0),
  moved_on        date not null,
  method          public.payment_method,
  reason          text check (reason is null or char_length(reason) <= 300),
  reversed_at     timestamptz,
  reversed_by     uuid references public.profiles (id) on delete set null,
  reversal_reason text check (reversal_reason is null or char_length(reversal_reason) <= 300),
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint deposit_movements_kind_method_check check (kind = 'desconto' or method is not null),
  constraint deposit_movements_kind_reason_check check (kind <> 'desconto' or reason is not null),
  constraint deposit_movements_reversal_check check ((reversed_at is null) = (reversal_reason is null))
);

create index deposit_movements_rental_idx on public.deposit_movements (rental_id);
create index deposit_movements_moved_idx on public.deposit_movements (moved_on) where reversed_at is null;

create trigger deposit_movements_set_updated_at before update on public.deposit_movements
  for each row execute function private.set_updated_at();
create trigger deposit_movements_audit after insert or update on public.deposit_movements
  for each row execute function private.audit_row_change();

create view public.rental_deposits
with (security_invoker = true)
as
select
  r.id as rental_id,
  r.number,
  r.status,
  r.start_date,
  r.driver_id,
  r.vehicle_id,
  r.deposit_amount as contracted,
  coalesce(sum(m.amount) filter (where m.kind = 'recebimento'), 0)::numeric(14, 2) as received,
  coalesce(sum(m.amount) filter (where m.kind = 'desconto'), 0)::numeric(14, 2) as discounted,
  coalesce(sum(m.amount) filter (where m.kind = 'devolucao'), 0)::numeric(14, 2) as refunded,
  (coalesce(sum(m.amount) filter (where m.kind = 'recebimento'), 0)
   - coalesce(sum(m.amount) filter (where m.kind in ('desconto', 'devolucao')), 0))::numeric(14, 2) as balance,
  (r.deposit_amount - coalesce(sum(m.amount) filter (where m.kind = 'recebimento'), 0))::numeric(14, 2) as to_receive,
  max(m.moved_on) filter (where m.kind = 'recebimento') as last_received_on
from public.rentals r
left join public.deposit_movements m on m.rental_id = r.id and m.reversed_at is null
group by r.id;

comment on view public.rental_deposits is 'Saldo da caução por locação (contratado, recebido, descontado, devolvido).';

create or replace function private.deposit_totals(p_rental uuid, out received numeric, out retained numeric, out refunded numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount) filter (where kind = 'recebimento'), 0),
         coalesce(sum(amount) filter (where kind = 'desconto'), 0),
         coalesce(sum(amount) filter (where kind = 'devolucao'), 0)
    from public.deposit_movements where rental_id = p_rental and reversed_at is null;
$$;

create or replace function public.deposit_register(
  p_rental uuid,
  p_kind public.deposit_movement_kind,
  p_amount numeric,
  p_date date,
  p_method public.payment_method default null,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals;
  t record;
  v_id uuid;
  v_amount numeric := round(p_amount, 2);
begin
  perform private.require_finance();
  r := private.lock_rental(p_rental);
  if p_amount is null or p_amount <= 0 then
    raise exception 'Informe o valor.' using errcode = '22023';
  end if;
  if p_date is null or p_date > private.today_br() then
    raise exception 'Informe uma data válida (não pode ser futura).' using errcode = '22023';
  end if;
  if p_kind in ('recebimento', 'devolucao') and p_method is null then
    raise exception 'Informe a forma de pagamento.' using errcode = '22023';
  end if;
  select * into t from private.deposit_totals(r.id);
  if p_kind = 'recebimento' then
    if r.status = 'cancelada' then
      raise exception 'Locação cancelada não recebe caução.' using errcode = 'P0001';
    end if;
    if t.received + v_amount > r.deposit_amount then
      raise exception 'O valor ultrapassa a caução contratada (R$ %; já recebido R$ %).',
        private.fmt_money(r.deposit_amount), private.fmt_money(t.received) using errcode = '23514';
    end if;
  elsif v_amount > t.received - t.retained - t.refunded then
    raise exception 'O valor ultrapassa o saldo da caução (R$ %).',
      private.fmt_money(t.received - t.retained - t.refunded) using errcode = '23514';
  end if;

  insert into public.deposit_movements (rental_id, kind, amount, moved_on, method, reason)
  values (r.id, p_kind, v_amount, p_date, case when p_kind = 'desconto' then null else p_method end,
          case when p_kind = 'desconto' then private.required_reason(p_reason, 'a justificativa do desconto')
               else nullif(left(btrim(p_reason), 300), '') end)
  returning id into v_id;

  perform private.log_rental_event(r.id, 'caucao',
    format('Caução — %s: R$ %s%s', case p_kind when 'recebimento' then 'recebimento' when 'desconto' then 'desconto'
           else 'devolução' end, private.fmt_money(v_amount), coalesce(' (' || nullif(btrim(p_reason), '') || ')', '')),
    jsonb_build_object('deposit_movement_id', v_id));
  return v_id;
end;
$$;

create or replace function public.deposit_reverse(p_movement uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.deposit_movements;
  t record;
  v_reason text;
begin
  perform private.require_finance();
  v_reason := private.required_reason(p_reason, 'o motivo do estorno');
  select * into m from public.deposit_movements where id = p_movement;
  if not found then
    raise exception 'Movimento não encontrado.' using errcode = 'P0002';
  end if;
  perform private.lock_rental(m.rental_id);
  select * into m from public.deposit_movements where id = p_movement for update;
  if m.reversed_at is not null then
    raise exception 'Este movimento já foi estornado.' using errcode = 'P0001';
  end if;
  update public.deposit_movements set reversed_at = now(), reversed_by = auth.uid(), reversal_reason = v_reason where id = m.id;
  select * into t from private.deposit_totals(m.rental_id);
  if t.received - t.retained - t.refunded < 0 then
    raise exception 'Estorne antes os descontos/devoluções que dependem deste recebimento.' using errcode = '23514';
  end if;
  perform private.log_rental_event(m.rental_id, 'estorno',
    format('Estorno de movimento da caução (%s, R$ %s): %s', m.kind, private.fmt_money(m.amount), v_reason),
    jsonb_build_object('deposit_movement_id', m.id));
end;
$$;

-- -----------------------------------------------------------------------------
-- Manutenções
-- -----------------------------------------------------------------------------
create table public.maintenance_records (
  id              uuid primary key default gen_random_uuid(),
  number          bigint generated always as identity unique,
  vehicle_id      uuid not null references public.vehicles (id) on delete restrict,
  rental_id       uuid references public.rentals (id) on delete restrict,
  category_id     uuid not null references public.maintenance_categories (id) on delete restrict,
  kind            public.maintenance_kind not null,
  description     text not null check (char_length(btrim(description)) between 3 and 500),
  service_date    date not null,
  odometer_km     integer check (odometer_km is null or odometer_km between 0 and 3000000),
  supplier        text check (supplier is null or char_length(supplier) <= 150),
  labor_amount    numeric(14, 2) not null default 0 check (labor_amount >= 0),
  parts_amount    numeric(14, 2) not null default 0 check (parts_amount >= 0),
  total_amount    numeric(14, 2) generated always as (labor_amount + parts_amount) stored,
  payment_method  public.payment_method,
  payment_status  public.payable_status not null default 'pendente',
  due_date        date,
  paid_on         date,
  notes           text check (notes is null or char_length(notes) <= 2000),
  cancel_reason   text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  canceled_at     timestamptz,
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint maintenance_records_paid_check check (payment_status <> 'pago' or paid_on is not null),
  constraint maintenance_records_cancel_check check (payment_status <> 'cancelado' or cancel_reason is not null)
);

comment on table public.maintenance_records is 'Despesas de manutenção, sempre associadas a um veículo. Canceladas, nunca apagadas.';

create index maintenance_records_vehicle_idx on public.maintenance_records (vehicle_id, service_date desc);
create index maintenance_records_category_idx on public.maintenance_records (category_id, service_date desc);
create index maintenance_records_date_idx on public.maintenance_records (service_date desc);
create index maintenance_records_rental_idx on public.maintenance_records (rental_id) where rental_id is not null;

create or replace function private.guard_maintenance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vehicle public.vehicles;
  v_active boolean;
begin
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_by := coalesce((select auth.uid()), old.updated_by);
    if old.payment_status = 'cancelado' then
      raise exception 'Manutenção cancelada não pode ser alterada.' using errcode = 'P0001';
    end if;
    if new.vehicle_id <> old.vehicle_id then
      raise exception 'O veículo de uma manutenção não muda; cancele e registre novamente.' using errcode = 'P0001';
    end if;
  end if;

  if new.payment_status = 'cancelado' then
    if (select auth.uid()) is not null and not private.has_role('admin', 'gerente') then
      raise exception 'Apenas administradores e gerentes cancelam manutenções.' using errcode = '42501';
    end if;
    if new.cancel_reason is null or char_length(btrim(new.cancel_reason)) < 3 then
      raise exception 'Informe o motivo do cancelamento.' using errcode = '23514';
    end if;
    new.canceled_at := coalesce(new.canceled_at, now());
    return new;
  end if;
  new.cancel_reason := null;
  new.canceled_at := null;

  if tg_op = 'INSERT' then
    select * into v_vehicle from public.vehicles where id = new.vehicle_id;
    if v_vehicle.deleted_at is not null then
      raise exception 'Veículo excluído.' using errcode = 'P0001';
    end if;
  end if;
  if new.service_date > private.today_br() then
    raise exception 'A data da manutenção não pode ser futura.' using errcode = '23514';
  end if;
  if new.payment_status = 'pendente' then
    new.paid_on := null;
  elsif new.paid_on > private.today_br() then
    raise exception 'A data do pagamento não pode ser futura.' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' or new.category_id is distinct from old.category_id then
    select active into v_active from public.maintenance_categories where id = new.category_id;
    if not coalesce(v_active, false) then
      raise exception 'Categoria de manutenção inativa.' using errcode = '23514';
    end if;
  end if;
  if new.rental_id is not null and (tg_op = 'INSERT' or new.rental_id is distinct from old.rental_id)
     and not exists (select 1 from public.rental_vehicles where rental_id = new.rental_id and vehicle_id = new.vehicle_id) then
    raise exception 'A locação informada não usou este veículo.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger maintenance_records_guard
  before insert or update on public.maintenance_records
  for each row execute function private.guard_maintenance();
create trigger maintenance_records_set_updated_at
  before update on public.maintenance_records
  for each row execute function private.set_updated_at();
create trigger maintenance_records_audit
  after insert or update on public.maintenance_records
  for each row execute function private.audit_row_change();

-- A quilometragem informada na manutenção atualiza a do veículo (nunca para menos).
create or replace function private.maintenance_update_odometer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.payment_status <> 'cancelado' and new.odometer_km is not null then
    update public.vehicles set odometer_km = new.odometer_km
     where id = new.vehicle_id and deleted_at is null and odometer_km < new.odometer_km;
  end if;
  return null;
end;
$$;

create trigger maintenance_records_odometer
  after insert or update of odometer_km, payment_status on public.maintenance_records
  for each row execute function private.maintenance_update_odometer();

create table public.maintenance_files (
  id             uuid primary key default gen_random_uuid(),
  maintenance_id uuid not null references public.maintenance_records (id) on delete restrict,
  kind           public.maintenance_file_kind not null,
  storage_path   text not null unique,
  thumb_path     text,
  file_name      text check (file_name is null or char_length(file_name) <= 255),
  mime_type      text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes     integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  sha256         text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  constraint maintenance_files_path_check check (storage_path like 'maintenance/' || maintenance_id::text || '/%'),
  constraint maintenance_files_thumb_check check (thumb_path is null or thumb_path like 'maintenance/' || maintenance_id::text || '/%')
);

comment on table public.maintenance_files is 'Fotos, notas fiscais e comprovantes de manutenção no bucket privado `vehicles`, caminho maintenance/{id}/{tipo}/{uuid}.ext.';
create index maintenance_files_parent_idx on public.maintenance_files (maintenance_id, created_at desc);
create trigger maintenance_files_audit after insert or delete on public.maintenance_files
  for each row execute function private.audit_row_change();

-- -----------------------------------------------------------------------------
-- Outras despesas operacionais (contas a pagar)
-- -----------------------------------------------------------------------------
create table public.expenses (
  id              uuid primary key default gen_random_uuid(),
  number          bigint generated always as identity unique,
  category        public.expense_category not null,
  vehicle_id      uuid references public.vehicles (id) on delete restrict,
  description     text not null check (char_length(btrim(description)) between 3 and 300),
  competence_date date not null,
  due_date        date,
  amount          numeric(14, 2) not null check (amount > 0),
  status          public.payable_status not null default 'pendente',
  paid_on         date,
  payment_method  public.payment_method,
  supplier        text check (supplier is null or char_length(supplier) <= 150),
  notes           text check (notes is null or char_length(notes) <= 2000),
  cancel_reason   text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  canceled_at     timestamptz,
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint expenses_paid_check check (status <> 'pago' or paid_on is not null),
  constraint expenses_cancel_check check (status <> 'cancelado' or cancel_reason is not null)
);

comment on table public.expenses is 'Despesas operacionais (seguro, IPVA, rastreador...). Associadas a um veículo ou à operação geral (vehicle_id nulo).';

create index expenses_competence_idx on public.expenses (competence_date desc);
create index expenses_vehicle_idx on public.expenses (vehicle_id, competence_date desc) where vehicle_id is not null;
create index expenses_due_idx on public.expenses (due_date) where status = 'pendente';

create or replace function private.guard_expense()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_by := coalesce((select auth.uid()), old.updated_by);
    if old.status = 'cancelado' then
      raise exception 'Despesa cancelada não pode ser alterada.' using errcode = 'P0001';
    end if;
  end if;
  if new.status = 'cancelado' then
    if new.cancel_reason is null or char_length(btrim(new.cancel_reason)) < 3 then
      raise exception 'Informe o motivo do cancelamento.' using errcode = '23514';
    end if;
    new.canceled_at := coalesce(new.canceled_at, now());
    return new;
  end if;
  new.cancel_reason := null;
  new.canceled_at := null;
  if new.status = 'pendente' then
    new.paid_on := null;
  elsif new.paid_on > private.today_br() then
    raise exception 'A data do pagamento não pode ser futura.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger expenses_guard before insert or update on public.expenses
  for each row execute function private.guard_expense();
create trigger expenses_set_updated_at before update on public.expenses
  for each row execute function private.set_updated_at();
create trigger expenses_audit after insert or update on public.expenses
  for each row execute function private.audit_row_change();

-- Arquivos financeiros (bucket `financial-documents`, restrito a admin/gerente)
create table public.expense_files (
  id           uuid primary key default gen_random_uuid(),
  expense_id   uuid not null references public.expenses (id) on delete restrict,
  kind         public.finance_file_kind not null,
  storage_path text not null unique,
  thumb_path   text,
  file_name    text check (file_name is null or char_length(file_name) <= 255),
  mime_type    text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes   integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  sha256       text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  constraint expense_files_path_check check (storage_path like 'expenses/' || expense_id::text || '/%'),
  constraint expense_files_thumb_check check (thumb_path is null or thumb_path like 'expenses/' || expense_id::text || '/%')
);
create index expense_files_parent_idx on public.expense_files (expense_id, created_at desc);
create trigger expense_files_audit after insert or delete on public.expense_files
  for each row execute function private.audit_row_change();

create table public.payment_files (
  id           uuid primary key default gen_random_uuid(),
  payment_id   uuid not null references public.payments (id) on delete restrict,
  kind         public.finance_file_kind not null,
  storage_path text not null unique,
  thumb_path   text,
  file_name    text check (file_name is null or char_length(file_name) <= 255),
  mime_type    text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes   integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  sha256       text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  constraint payment_files_path_check check (storage_path like 'payments/' || payment_id::text || '/%'),
  constraint payment_files_thumb_check check (thumb_path is null or thumb_path like 'payments/' || payment_id::text || '/%')
);
create index payment_files_parent_idx on public.payment_files (payment_id, created_at desc);
create trigger payment_files_audit after insert or delete on public.payment_files
  for each row execute function private.audit_row_change();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.payments enable row level security;
alter table public.receivable_adjustments enable row level security;
alter table public.deposit_movements enable row level security;
alter table public.maintenance_records enable row level security;
alter table public.maintenance_files enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_files enable row level security;
alter table public.payment_files enable row level security;

-- Financeiro: somente administradores e gerentes. Escrita apenas pelas RPCs.
create policy payments_select_finance on public.payments
  for select to authenticated using ((select private.has_role('admin', 'gerente')));
create policy receivable_adjustments_select_finance on public.receivable_adjustments
  for select to authenticated using ((select private.has_role('admin', 'gerente')));
create policy deposit_movements_select_finance on public.deposit_movements
  for select to authenticated using ((select private.has_role('admin', 'gerente')));

-- Manutenção: equipe ativa registra e consulta; cancelamento por admin/gerente (trigger).
create policy maintenance_records_select_staff on public.maintenance_records
  for select to authenticated using ((select private.is_staff()));
create policy maintenance_records_insert_staff on public.maintenance_records
  for insert to authenticated with check ((select private.is_staff()));
create policy maintenance_records_update_staff on public.maintenance_records
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

create policy maintenance_files_select_staff on public.maintenance_files
  for select to authenticated using ((select private.is_staff()));
create policy maintenance_files_insert_staff on public.maintenance_files
  for insert to authenticated with check ((select private.is_staff()));
create policy maintenance_files_delete_manager on public.maintenance_files
  for delete to authenticated using ((select private.has_role('admin', 'gerente')));

-- Despesas operacionais e arquivos financeiros: admin/gerente.
create policy expenses_select_finance on public.expenses
  for select to authenticated using ((select private.has_role('admin', 'gerente')));
create policy expenses_insert_finance on public.expenses
  for insert to authenticated with check ((select private.has_role('admin', 'gerente')));
create policy expenses_update_finance on public.expenses
  for update to authenticated
  using ((select private.has_role('admin', 'gerente'))) with check ((select private.has_role('admin', 'gerente')));

create policy expense_files_select_finance on public.expense_files
  for select to authenticated using ((select private.has_role('admin', 'gerente')));
create policy expense_files_insert_finance on public.expense_files
  for insert to authenticated with check ((select private.has_role('admin', 'gerente')));
create policy expense_files_delete_finance on public.expense_files
  for delete to authenticated using ((select private.has_role('admin', 'gerente')));

create policy payment_files_select_finance on public.payment_files
  for select to authenticated using ((select private.has_role('admin', 'gerente')));
create policy payment_files_insert_finance on public.payment_files
  for insert to authenticated with check ((select private.has_role('admin', 'gerente')));
create policy payment_files_delete_finance on public.payment_files
  for delete to authenticated using ((select private.has_role('admin', 'gerente')));

revoke all on public.payments, public.receivable_adjustments, public.deposit_movements, public.maintenance_records,
  public.maintenance_files, public.expenses, public.expense_files, public.payment_files, public.rental_deposits from anon;
revoke insert, update, delete, truncate on public.payments, public.receivable_adjustments, public.deposit_movements from authenticated;
revoke delete, truncate on public.maintenance_records, public.expenses from authenticated;
revoke update, truncate on public.maintenance_files, public.expense_files, public.payment_files from authenticated;

-- Storage: comprovantes financeiros só para admin/gerente (antes: toda a equipe).
drop policy storage_private_select on storage.objects;
drop policy storage_private_insert on storage.objects;

create policy storage_private_select on storage.objects
  for select to authenticated
  using (bucket_id in ('drivers', 'vehicles', 'contracts', 'inspections') and (select private.is_staff()));
create policy storage_private_insert on storage.objects
  for insert to authenticated
  with check (bucket_id in ('drivers', 'vehicles', 'contracts', 'inspections') and (select private.is_staff()));
create policy storage_finance_select on storage.objects
  for select to authenticated
  using (bucket_id = 'financial-documents' and (select private.has_role('admin', 'gerente')));
create policy storage_finance_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'financial-documents' and (select private.has_role('admin', 'gerente')));

-- -----------------------------------------------------------------------------
-- Alertas de manutenção preventiva (km e/ou periodicidade da categoria)
-- -----------------------------------------------------------------------------
create or replace function public.maintenance_alerts(p_vehicle uuid default null)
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
  state text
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
           case when c.interval_km is not null and l.odometer_km is not null then l.odometer_km + c.interval_km end as next_km
      from public.vehicles v
      cross join public.maintenance_categories c
      left join lateral (
        select m.service_date, m.odometer_km
          from public.maintenance_records m
         where m.vehicle_id = v.id and m.category_id = c.id and m.payment_status <> 'cancelado'
         order by m.service_date desc, m.created_at desc
         limit 1
      ) l on true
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
         end as state
    from base b cross join cfg
   order by b.vehicle_id, b.category_name;
$$;

-- -----------------------------------------------------------------------------
-- Resumos financeiros (competência × caixa). Cauções nunca entram como receita.
-- -----------------------------------------------------------------------------
create or replace function public.finance_summary(
  p_from date,
  p_to date,
  p_vehicle uuid default null,
  p_driver uuid default null,
  p_rental uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_br();
  v_rent numeric; v_km numeric; v_surcharge numeric; v_discount numeric;
  v_received numeric; v_maint numeric; v_maint_paid numeric; v_maint_prev numeric; v_maint_corr numeric;
  v_exp numeric; v_exp_paid numeric;
  v_open numeric; v_overdue numeric; v_overdue_count integer; v_due_to_date numeric;
  v_dep_in numeric; v_dep_retained numeric; v_dep_out numeric;
  v_general boolean := p_driver is null and p_rental is null;
begin
  perform private.require_finance();
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if p_to - p_from > 3660 then
    raise exception 'O período máximo é de 10 anos.' using errcode = '22023';
  end if;

  -- Competência: parcelas devidas (vencimento) no período
  select coalesce(sum(original_amount) filter (where kind = 'aluguel'), 0),
         coalesce(sum(original_amount) filter (where kind = 'km_excedente'), 0)
    into v_rent, v_km
    from public.receivables
   where status <> 'cancelado' and due_date between p_from and p_to
     and (p_vehicle is null or vehicle_id = p_vehicle)
     and (p_driver is null or driver_id = p_driver)
     and (p_rental is null or rental_id = p_rental);

  select coalesce(sum(a.amount) filter (where a.kind in ('juros', 'multa')), 0),
         coalesce(sum(a.amount) filter (where a.kind = 'desconto'), 0)
    into v_surcharge, v_discount
    from public.receivable_adjustments a
    join public.receivables r on r.id = a.receivable_id
   where a.reversed_at is null and r.status <> 'cancelado' and a.adjusted_on between p_from and p_to
     and (p_vehicle is null or r.vehicle_id = p_vehicle)
     and (p_driver is null or r.driver_id = p_driver)
     and (p_rental is null or r.rental_id = p_rental);

  -- Caixa: dinheiro recebido no período
  select coalesce(sum(amount), 0) into v_received
    from public.payments
   where reversed_at is null and paid_on between p_from and p_to
     and (p_vehicle is null or vehicle_id = p_vehicle)
     and (p_driver is null or driver_id = p_driver)
     and (p_rental is null or rental_id = p_rental);

  select coalesce(sum(m.total_amount), 0),
         coalesce(sum(m.total_amount) filter (where m.kind = 'preventiva'), 0),
         coalesce(sum(m.total_amount) filter (where m.kind = 'corretiva'), 0)
    into v_maint, v_maint_prev, v_maint_corr
    from public.maintenance_records m
    left join public.rentals r on r.id = m.rental_id
   where m.payment_status <> 'cancelado' and m.service_date between p_from and p_to
     and (p_vehicle is null or m.vehicle_id = p_vehicle)
     and (p_driver is null or r.driver_id = p_driver)
     and (p_rental is null or m.rental_id = p_rental);

  select coalesce(sum(m.total_amount), 0) into v_maint_paid
    from public.maintenance_records m
    left join public.rentals r on r.id = m.rental_id
   where m.payment_status = 'pago' and m.paid_on between p_from and p_to
     and (p_vehicle is null or m.vehicle_id = p_vehicle)
     and (p_driver is null or r.driver_id = p_driver)
     and (p_rental is null or m.rental_id = p_rental);

  -- Despesas operacionais não pertencem a motorista/locação: só entram na visão geral ou por veículo.
  select coalesce(sum(amount) filter (where status <> 'cancelado' and competence_date between p_from and p_to), 0),
         coalesce(sum(amount) filter (where status = 'pago' and paid_on between p_from and p_to), 0)
    into v_exp, v_exp_paid
    from public.expenses
   where v_general and (p_vehicle is null or vehicle_id = p_vehicle);

  -- Contas a receber das parcelas com vencimento no período
  select coalesce(sum(balance_amount) filter (where status in ('em_aberto', 'parcialmente_pago')), 0),
         coalesce(sum(balance_amount) filter (where status in ('em_aberto', 'parcialmente_pago') and due_date < v_today), 0),
         count(*) filter (where status in ('em_aberto', 'parcialmente_pago') and due_date < v_today),
         coalesce(sum(updated_amount) filter (where due_date < v_today), 0)
    into v_open, v_overdue, v_overdue_count, v_due_to_date
    from public.receivables
   where status <> 'cancelado' and due_date between p_from and p_to
     and (p_vehicle is null or vehicle_id = p_vehicle)
     and (p_driver is null or driver_id = p_driver)
     and (p_rental is null or rental_id = p_rental);

  select coalesce(sum(d.amount) filter (where d.kind = 'recebimento'), 0),
         coalesce(sum(d.amount) filter (where d.kind = 'desconto'), 0),
         coalesce(sum(d.amount) filter (where d.kind = 'devolucao'), 0)
    into v_dep_in, v_dep_retained, v_dep_out
    from public.deposit_movements d
    join public.rentals r on r.id = d.rental_id
   where d.reversed_at is null and d.moved_on between p_from and p_to
     and (p_vehicle is null or r.vehicle_id = p_vehicle)
     and (p_driver is null or r.driver_id = p_driver)
     and (p_rental is null or r.id = p_rental);

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'competence', jsonb_build_object(
      'rent', v_rent, 'km_excess', v_km, 'surcharges', v_surcharge, 'discounts', v_discount,
      'revenue', v_rent + v_km + v_surcharge - v_discount,
      'maintenance', v_maint, 'maintenance_preventive', v_maint_prev, 'maintenance_corrective', v_maint_corr,
      'expenses', v_exp,
      'rental_result', v_rent + v_km + v_surcharge - v_discount - v_maint,
      'result', v_rent + v_km + v_surcharge - v_discount - v_maint - v_exp
    ),
    'cash', jsonb_build_object(
      'received', v_received, 'maintenance_paid', v_maint_paid, 'expenses_paid', v_exp_paid,
      'result', v_received - v_maint_paid - v_exp_paid
    ),
    'receivables', jsonb_build_object(
      'open', v_open, 'overdue', v_overdue, 'overdue_count', v_overdue_count, 'due_to_date', v_due_to_date,
      'default_rate', case when v_due_to_date > 0 then round(v_overdue / v_due_to_date * 100, 2) else 0 end
    ),
    'deposits', jsonb_build_object('received', v_dep_in, 'retained', v_dep_retained, 'refunded', v_dep_out)
  );
end;
$$;

create or replace function public.finance_by_vehicle(p_from date, p_to date)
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
  result_cash numeric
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
  return query
  with figures as (
    select v.id, v.plate, v.brand, v.model, v.status, v.deleted_at,
      coalesce((select sum(r.original_amount) from public.receivables r
                 where r.vehicle_id = v.id and r.status <> 'cancelado' and r.due_date between p_from and p_to), 0)
      + coalesce((select sum(case when a.kind = 'desconto' then -a.amount else a.amount end)
                    from public.receivable_adjustments a join public.receivables r on r.id = a.receivable_id
                   where r.vehicle_id = v.id and r.status <> 'cancelado' and a.reversed_at is null
                     and a.adjusted_on between p_from and p_to), 0) as revenue,
      coalesce((select sum(p.amount) from public.payments p
                 where p.vehicle_id = v.id and p.reversed_at is null and p.paid_on between p_from and p_to), 0) as received,
      coalesce((select sum(m.total_amount) from public.maintenance_records m
                 where m.vehicle_id = v.id and m.payment_status <> 'cancelado' and m.service_date between p_from and p_to), 0) as maintenance,
      coalesce((select sum(m.total_amount) from public.maintenance_records m
                 where m.vehicle_id = v.id and m.payment_status = 'pago' and m.paid_on between p_from and p_to), 0) as maintenance_paid,
      coalesce((select sum(e.amount) from public.expenses e
                 where e.vehicle_id = v.id and e.status <> 'cancelado' and e.competence_date between p_from and p_to), 0) as expenses,
      coalesce((select sum(e.amount) from public.expenses e
                 where e.vehicle_id = v.id and e.status = 'pago' and e.paid_on between p_from and p_to), 0) as expenses_paid
    from public.vehicles v
  )
  select f.id, f.plate, f.brand, f.model, f.status,
         f.revenue, f.received, f.maintenance, f.maintenance_paid, f.expenses, f.expenses_paid,
         f.revenue - f.maintenance - f.expenses, f.received - f.maintenance_paid - f.expenses_paid
    from figures f
   where f.deleted_at is null
      or f.revenue <> 0 or f.received <> 0 or f.maintenance <> 0 or f.expenses <> 0
   order by f.revenue - f.maintenance - f.expenses desc, f.plate;
end;
$$;

create or replace function public.maintenance_by_category(p_from date, p_to date, p_vehicle uuid default null)
returns table (category_id uuid, category_name text, kind public.maintenance_kind, records bigint, total numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_staff() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, m.kind, count(*), sum(m.total_amount)
    from public.maintenance_records m
    join public.maintenance_categories c on c.id = m.category_id
   where m.payment_status <> 'cancelado' and m.service_date between p_from and p_to
     and (p_vehicle is null or m.vehicle_id = p_vehicle)
   group by c.id, c.name, m.kind
   order by sum(m.total_amount) desc;
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilégios das funções
-- -----------------------------------------------------------------------------
revoke all on function
  private.fmt_money(numeric),
  private.require_finance(),
  private.required_reason(text, text),
  private.refresh_receivable(uuid),
  private.lock_receivable(uuid),
  private.receivable_label(public.receivables),
  private.deposit_totals(uuid)
from public, anon, authenticated;

revoke all on function
  public.receivable_late_charges(uuid, date),
  public.receivable_pay(uuid, date, numeric, public.payment_method, text, text, numeric, numeric, numeric, text),
  public.receivable_adjust(uuid, public.adjustment_kind, numeric, text, date),
  public.payment_reverse(uuid, text),
  public.adjustment_reverse(uuid, text),
  public.deposit_register(uuid, public.deposit_movement_kind, numeric, date, public.payment_method, text),
  public.deposit_reverse(uuid, text),
  public.maintenance_alerts(uuid),
  public.finance_summary(date, date, uuid, uuid, uuid),
  public.finance_by_vehicle(date, date),
  public.maintenance_by_category(date, date, uuid)
from public, anon;

grant execute on function
  public.receivable_late_charges(uuid, date),
  public.receivable_pay(uuid, date, numeric, public.payment_method, text, text, numeric, numeric, numeric, text),
  public.receivable_adjust(uuid, public.adjustment_kind, numeric, text, date),
  public.payment_reverse(uuid, text),
  public.adjustment_reverse(uuid, text),
  public.deposit_register(uuid, public.deposit_movement_kind, numeric, date, public.payment_method, text),
  public.deposit_reverse(uuid, text),
  public.maintenance_alerts(uuid),
  public.finance_summary(date, date, uuid, uuid, uuid),
  public.finance_by_vehicle(date, date),
  public.maintenance_by_category(date, date, uuid)
to authenticated;
