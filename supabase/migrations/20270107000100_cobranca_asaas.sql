-- =============================================================================
-- Cobrança automática das mensalidades pelo Asaas
-- =============================================================================
-- Fluxo:
--   * O administrador da locadora ativa a cobrança automática informando os dados de
--     cobrança (o CPF/CNPJ vai direto para o Asaas; aqui fica só o id do cliente).
--   * O agendador do banco (pg_cron) chama a aplicação quando há locadoras a cobrar:
--     `charge_days_before` dias antes do vencimento (fim do teste ou fim do período pago).
--   * A aplicação gera a cobrança avulsa no Asaas (Pix, boleto ou cartão, à escolha do
--     cliente na fatura) com o valor calculado AQUI (preço por veículo × veículos).
--   * O webhook do Asaas confirma o pagamento: registra a mensalidade e libera o acesso.
--     Estorno no Asaas desfaz o pagamento. Cada evento é processado uma única vez.
-- Cobrança avulsa (e não assinatura do Asaas) porque o valor muda com a frota.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Estrutura
-- -----------------------------------------------------------------------------

alter table public.tenants add column asaas_customer_id text;
create unique index tenants_asaas_customer_idx on public.tenants (asaas_customer_id) where asaas_customer_id is not null;
comment on column public.tenants.asaas_customer_id is
  'Cliente no Asaas (cobrança automática ativa). Os dados de cobrança (CPF/CNPJ etc.) ficam no Asaas.';

alter table public.platform_settings
  add column charge_days_before smallint not null default 7 check (charge_days_before between 1 and 30);
comment on column public.platform_settings.charge_days_before is
  'Quantos dias antes do vencimento a cobrança automática é gerada.';

create table public.tenant_charges (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references public.tenants (id) on delete cascade,
  provider          text not null default 'asaas' check (provider in ('asaas')),
  external_id       text unique,
  status            text not null default 'criando'
                    check (status in ('criando', 'pendente', 'vencida', 'paga', 'cancelada', 'estornada', 'erro')),
  amount            numeric(14, 2) not null check (amount > 0),
  vehicles          integer not null check (vehicles >= 1),
  price_per_vehicle numeric(14, 2) not null check (price_per_vehicle >= 0),
  due_date          date not null,
  billing_type      text,
  invoice_url       text check (invoice_url is null or invoice_url ~ '^https://'),
  bank_slip_url     text check (bank_slip_url is null or bank_slip_url ~ '^https://'),
  paid_on           date,
  net_amount        numeric(14, 2),
  payment_id        uuid references public.tenant_payments (id) on delete set null,
  error             text check (error is null or char_length(error) <= 500),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table public.tenant_charges is
  'Cobranças das mensalidades geradas no Asaas. Uma cobrança em aberto (criando/pendente/vencida) por locadora.';

create unique index tenant_charges_open_idx on public.tenant_charges (tenant_id) where status in ('criando', 'pendente', 'vencida');
create index tenant_charges_tenant_idx on public.tenant_charges (tenant_id, created_at desc);
create trigger tenant_charges_set_updated_at before update on public.tenant_charges
  for each row execute function private.set_updated_at();

alter table public.tenant_charges enable row level security;
revoke all on public.tenant_charges from anon, authenticated;

-- Eventos recebidos do Asaas (o Asaas entrega "pelo menos uma vez": o id evita processar duas vezes).
create table private.asaas_events (
  id          text primary key,
  event       text not null,
  payment_id  text,
  charge_id   uuid,
  outcome     text,
  payload     jsonb,
  received_at timestamptz not null default now()
);
create index asaas_events_payment_idx on private.asaas_events (payment_id);
revoke all on private.asaas_events from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Pagamento e estorno (compartilhados pelo painel e pelo webhook)
-- -----------------------------------------------------------------------------

create or replace function private.platform_apply_payment(
  p_tenant uuid, p_amount numeric, p_paid_on date, p_months integer,
  p_period_start date, p_method text, p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.platform_settings;
  t public.tenants;
  v_start date;
  v_end date;
  v_id uuid;
  v_today date := private.today_br();
begin
  select * into s from public.platform_settings where id = 1;
  select * into t from public.tenants where id = p_tenant for update;
  if not found then
    raise exception 'Locadora não encontrada.' using errcode = 'P0002';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Informe o valor pago.' using errcode = '22023';
  end if;
  if p_months is null or p_months not between 1 and 24 then
    raise exception 'O pagamento cobre de 1 a 24 meses.' using errcode = '22023';
  end if;
  if p_paid_on is null or p_paid_on > v_today then
    raise exception 'A data do pagamento não pode ser futura.' using errcode = '22023';
  end if;
  -- Início do período: continua de onde o anterior parou (se ainda dentro da tolerância);
  -- primeiro pagamento durante o teste começa quando o teste termina; atraso longo recomeça hoje.
  v_start := coalesce(p_period_start, case
    when t.paid_until is null then greatest(v_today, (t.trial_ends_at at time zone 'America/Sao_Paulo')::date)
    when t.paid_until + 1 >= v_today - s.grace_days then t.paid_until + 1
    else v_today end);
  v_end := (v_start + make_interval(months => p_months))::date - 1;

  insert into public.tenant_payments (tenant_id, amount, paid_on, months, period_start, period_end, method, notes, created_by)
  values (t.id, round(p_amount, 2), p_paid_on, p_months, v_start, v_end, coalesce(p_method, 'pix'), nullif(btrim(p_notes), ''), auth.uid())
  returning id into v_id;
  update public.tenants set paid_until = greatest(coalesce(paid_until, v_end), v_end) where id = t.id;
  perform private.platform_log('platform.payment', t.id,
    jsonb_build_object('payment_id', v_id, 'amount', p_amount, 'period_start', v_start, 'period_end', v_end, 'method', p_method));
  return v_id;
end;
$$;

create or replace function private.platform_undo_payment(p_payment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tp public.tenant_payments;
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Informe o motivo do estorno.' using errcode = '22023';
  end if;
  select * into tp from public.tenant_payments where id = p_payment for update;
  if not found or tp.reversed_at is not null then
    raise exception 'Pagamento não encontrado ou já estornado.' using errcode = 'P0002';
  end if;
  update public.tenant_payments set reversed_at = now(), reversed_by = auth.uid(), reversal_reason = btrim(p_reason) where id = tp.id;
  update public.tenants
     set paid_until = (select max(period_end) from public.tenant_payments where tenant_id = tp.tenant_id and reversed_at is null)
   where id = tp.tenant_id;
  perform private.platform_log('platform.payment_reverse', tp.tenant_id, jsonb_build_object('payment_id', tp.id, 'reason', p_reason));
end;
$$;

create or replace function public.platform_record_payment(
  p_tenant uuid, p_amount numeric, p_paid_on date, p_months integer,
  p_period_start date default null, p_method text default 'pix', p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return private.platform_apply_payment(p_tenant, p_amount, p_paid_on, p_months, p_period_start, p_method, p_notes);
end;
$$;

create or replace function public.platform_payment_reverse(p_payment uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  perform private.platform_undo_payment(p_payment, p_reason);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Cobranças
-- -----------------------------------------------------------------------------

-- Próximo vencimento: o último dia do teste (sem pagamento) ou o dia seguinte ao fim do período pago.
create or replace function private.platform_next_due(t public.tenants)
returns date
language sql
stable
set search_path = ''
as $$
  select case when t.paid_until is null then (t.trial_ends_at at time zone 'America/Sao_Paulo')::date else t.paid_until + 1 end
$$;

create or replace function private.platform_charge_json(c public.tenant_charges)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case when c.id is null then null else jsonb_build_object(
    'id', c.id, 'status', c.status, 'amount', c.amount, 'vehicles', c.vehicles, 'price_per_vehicle', c.price_per_vehicle,
    'due_date', c.due_date, 'billing_type', c.billing_type, 'invoice_url', c.invoice_url, 'bank_slip_url', c.bank_slip_url,
    'paid_on', c.paid_on, 'external_id', c.external_id, 'error', c.error, 'created_at', c.created_at) end
$$;

-- Locadoras com cobrança automática que precisam de uma cobrança agora (inclui retomada de
-- cobranças interrompidas no meio da criação).
create or replace function public.platform_billing_due_tenants(p_limit integer default 50)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.id
    from public.tenants t cross join public.platform_settings s
   where s.id = 1
     and t.asaas_customer_id is not null and not t.billing_exempt and t.suspended_at is null
     and private.platform_next_due(t) <= private.today_br() + s.charge_days_before
     and not exists (
       select 1 from public.tenant_charges c
        where c.tenant_id = t.id
          and (c.status in ('pendente', 'vencida') or (c.status = 'criando' and c.created_at > now() - interval '10 minutes')))
   order by private.platform_next_due(t)
   limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

-- Cobrança em aberto da locadora; sem ela, cria uma (status "criando") com o valor de hoje.
-- p_force: gera mesmo antes da antecedência configurada (botão "gerar cobrança").
-- Retorna null quando ainda não é hora de cobrar.
create or replace function public.platform_billing_charge_prepare(p_tenant uuid, p_force boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.platform_settings;
  t public.tenants;
  c public.tenant_charges;
  v_today date := private.today_br();
  v_next date;
  v_created boolean := false;
begin
  select * into s from public.platform_settings where id = 1;
  select * into t from public.tenants where id = p_tenant for update;
  if not found then
    raise exception 'Locadora não encontrada.' using errcode = 'P0002';
  end if;
  if t.billing_exempt then
    raise exception 'Locadora isenta de mensalidade.' using errcode = '22023';
  end if;
  if t.suspended_at is not null then
    raise exception 'Locadora suspensa.' using errcode = '22023';
  end if;
  if t.asaas_customer_id is null then
    raise exception 'A cobrança automática não está ativada para esta locadora.' using errcode = '22023';
  end if;

  select * into c from public.tenant_charges
   where tenant_id = t.id and status in ('criando', 'pendente', 'vencida') for update;
  if not found then
    v_next := private.platform_next_due(t);
    if not coalesce(p_force, false) and v_next > v_today + s.charge_days_before then
      return null;
    end if;
    insert into public.tenant_charges (tenant_id, amount, vehicles, price_per_vehicle, due_date)
    values (t.id, private.tenant_monthly_price(t, s), greatest(private.tenant_billable_vehicles(t.id), 1),
            coalesce(t.price_per_vehicle, s.price_per_vehicle), greatest(v_next, v_today))
    returning * into c;
    v_created := true;
  end if;

  return private.platform_charge_json(c) || jsonb_build_object(
    'created', v_created, 'tenant_id', t.id, 'tenant_name', t.name, 'customer_id', t.asaas_customer_id);
end;
$$;

-- A cobrança foi criada no Asaas.
create or replace function public.platform_billing_charge_created(
  p_charge uuid, p_external_id text, p_invoice_url text, p_bank_slip_url text, p_billing_type text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(p_external_id, '') = '' then
    raise exception 'Identificador da cobrança no Asaas ausente.' using errcode = '22023';
  end if;
  update public.tenant_charges
     set external_id = coalesce(external_id, p_external_id),
         invoice_url = coalesce(nullif(p_invoice_url, ''), invoice_url),
         bank_slip_url = coalesce(nullif(p_bank_slip_url, ''), bank_slip_url),
         billing_type = coalesce(nullif(p_billing_type, ''), billing_type),
         status = case when status in ('criando', 'erro') then case when due_date < private.today_br() then 'vencida' else 'pendente' end
                       else status end,
         error = null
   where id = p_charge;
  if not found then
    raise exception 'Cobrança não encontrada.' using errcode = 'P0002';
  end if;
end;
$$;

-- O Asaas recusou a criação (erro definitivo): a próxima execução tenta de novo.
create or replace function public.platform_billing_charge_failed(p_charge uuid, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.tenant_charges set status = 'erro', error = left(coalesce(nullif(btrim(p_error), ''), 'Falha ao gerar a cobrança.'), 500)
   where id = p_charge and status = 'criando'
$$;

-- A cobrança foi excluída no Asaas por iniciativa nossa (pagamento registrado à parte, cancelamento).
create or replace function public.platform_billing_charge_cancelled(p_charge uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.tenant_charges set status = 'cancelada'
   where id = p_charge and status in ('criando', 'pendente', 'vencida', 'erro')
$$;

create or replace function public.platform_billing_set_customer(p_tenant uuid, p_customer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(p_customer, '') !~ '^cus_[A-Za-z0-9]+$' then
    raise exception 'Cliente do Asaas inválido.' using errcode = '22023';
  end if;
  update public.tenants set asaas_customer_id = p_customer where id = p_tenant;
  if not found then
    raise exception 'Locadora não encontrada.' using errcode = 'P0002';
  end if;
  perform private.platform_log('platform.billing_customer', p_tenant, jsonb_build_object('provider', 'asaas', 'customer', p_customer));
end;
$$;

create or replace function private.platform_asaas_method(p_billing_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_billing_type
    when 'PIX' then 'pix'
    when 'BOLETO' then 'boleto'
    when 'CREDIT_CARD' then 'cartao'
    when 'DEBIT_CARD' then 'cartao'
    when 'TRANSFER' then 'transferencia'
    when 'DEPOSIT' then 'transferencia'
    else 'outro' end
$$;

create or replace function private.platform_try_date(p text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  return left(p, 10)::date;
exception when others then
  return null;
end;
$$;

-- Evento de cobrança do Asaas (webhook). Idempotente: o mesmo id de evento é processado uma vez.
-- Retorna o que foi feito (pago, vencida, cancelada, estornada, atualizada, ignorado, duplicado…).
create or replace function public.platform_billing_webhook(p_event_id text, p_event text, p_payment jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.tenant_charges;
  tp public.tenant_payments;
  v_inserted text;
  v_pid text := p_payment ->> 'id';
  v_ref text := p_payment ->> 'externalReference';
  v_today date := private.today_br();
  v_value numeric;
  v_paid date;
  v_payment uuid;
  v_out text;
begin
  if coalesce(p_event_id, '') = '' or coalesce(p_event, '') = '' then
    raise exception 'Evento inválido.' using errcode = '22023';
  end if;
  insert into private.asaas_events (id, event, payment_id, payload)
  values (p_event_id, p_event, v_pid, p_payment)
  on conflict (id) do nothing
  returning id into v_inserted;
  if v_inserted is null then
    return 'duplicado';
  end if;

  if v_pid is not null then
    select * into c from public.tenant_charges where external_id = v_pid for update;
  end if;
  if c.id is null and v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into c from public.tenant_charges where id = v_ref::uuid and provider = 'asaas' for update;
  end if;
  if c.id is null then
    update private.asaas_events set outcome = 'ignorado' where id = p_event_id;
    return 'ignorado';
  end if;
  if c.external_id is null and v_pid is not null then
    update public.tenant_charges set external_id = v_pid where id = c.id;
  end if;

  v_value := nullif(p_payment ->> 'value', '')::numeric;

  if p_event in ('PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED') then
    if c.payment_id is not null then
      v_out := 'ja_pago';
    else
      v_paid := least(coalesce(private.platform_try_date(p_payment ->> 'clientPaymentDate'),
                               private.platform_try_date(p_payment ->> 'paymentDate'),
                               private.platform_try_date(p_payment ->> 'confirmedDate'), v_today), v_today);
      v_payment := private.platform_apply_payment(
        c.tenant_id, coalesce(v_value, c.amount), v_paid, 1, null,
        private.platform_asaas_method(p_payment ->> 'billingType'), 'Asaas ' || coalesce(v_pid, c.external_id, c.id::text));
      update public.tenant_charges
         set status = 'paga', paid_on = v_paid, payment_id = v_payment, error = null,
             net_amount = nullif(p_payment ->> 'netValue', '')::numeric,
             billing_type = coalesce(p_payment ->> 'billingType', billing_type)
       where id = c.id;
      v_out := 'pago';
    end if;

  elsif p_event = 'PAYMENT_OVERDUE' then
    update public.tenant_charges set status = 'vencida' where id = c.id and status = 'pendente';
    v_out := case when found then 'vencida' else 'ignorado' end;

  elsif p_event = 'PAYMENT_DELETED' then
    update public.tenant_charges set status = 'cancelada' where id = c.id and status in ('criando', 'pendente', 'vencida', 'erro');
    v_out := case when found then 'cancelada' else 'ignorado' end;

  elsif p_event = 'PAYMENT_RESTORED' then
    if c.status = 'cancelada' and not exists (
         select 1 from public.tenant_charges o where o.tenant_id = c.tenant_id and o.status in ('criando', 'pendente', 'vencida')) then
      update public.tenant_charges set status = case when due_date < v_today then 'vencida' else 'pendente' end where id = c.id;
      v_out := 'restaurada';
    else
      v_out := 'ignorado';
    end if;

  elsif p_event in ('PAYMENT_CREATED', 'PAYMENT_UPDATED') then
    update public.tenant_charges
       set amount = coalesce(case when v_value > 0 then v_value end, amount),
           due_date = coalesce(private.platform_try_date(p_payment ->> 'dueDate'), due_date),
           invoice_url = case when p_payment ->> 'invoiceUrl' ~ '^https://' then p_payment ->> 'invoiceUrl' else invoice_url end,
           bank_slip_url = case when p_payment ->> 'bankSlipUrl' ~ '^https://' then p_payment ->> 'bankSlipUrl' else bank_slip_url end,
           billing_type = coalesce(p_payment ->> 'billingType', billing_type)
     where id = c.id and status in ('criando', 'pendente', 'vencida');
    v_out := case when found then 'atualizada' else 'ignorado' end;

  elsif p_event in ('PAYMENT_REFUNDED', 'PAYMENT_RECEIVED_IN_CASH_UNDONE') then
    select * into tp from public.tenant_payments where id = c.payment_id;
    if tp.id is not null and tp.reversed_at is null then
      perform private.platform_undo_payment(tp.id, 'Estornado no Asaas (' || p_event || ')');
    end if;
    update public.tenant_charges set status = 'estornada' where id = c.id and status = 'paga';
    v_out := case when found then 'estornada' else 'ignorado' end;

  elsif p_event in ('PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE', 'PAYMENT_PARTIALLY_REFUNDED') then
    -- Não desfaz o acesso automaticamente: fica sinalizado para a administração decidir.
    update public.tenant_charges
       set error = left(case p_event when 'PAYMENT_PARTIALLY_REFUNDED' then 'Estorno parcial no Asaas.' else 'Contestação (chargeback) no Asaas.' end, 500)
     where id = c.id;
    perform private.platform_log('platform.billing_alert', c.tenant_id, jsonb_build_object('event', p_event, 'charge_id', c.id));
    v_out := 'alerta';

  else
    v_out := 'ignorado';
  end if;

  update private.asaas_events set charge_id = c.id, outcome = v_out where id = p_event_id;
  return v_out;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Agendador (pg_cron + pg_net): chama a aplicação quando há locadoras a cobrar
-- -----------------------------------------------------------------------------

create or replace function public.platform_billing_set_dispatcher(p_url text, p_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_url !~ '^https?://' or char_length(coalesce(p_secret, '')) < 32 then
    raise exception 'Endereço ou segredo do gerador de cobranças inválido.' using errcode = '22023';
  end if;
  select id into v_id from vault.secrets where name = 'rodatrampo_billing_url';
  if v_id is null then perform vault.create_secret(p_url, 'rodatrampo_billing_url'); else perform vault.update_secret(v_id, p_url); end if;
  select id into v_id from vault.secrets where name = 'rodatrampo_billing_secret';
  if v_id is null then perform vault.create_secret(p_secret, 'rodatrampo_billing_secret'); else perform vault.update_secret(v_id, p_secret); end if;
end;
$$;

create or replace function private.platform_billing_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.platform_billing_due_tenants(1)) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'rodatrampo_billing_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'rodatrampo_billing_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  begin
    perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-vetta-cron', v_secret),
                          body := '{}'::jsonb, timeout_milliseconds := 55000);
  exception when others then
    raise notice 'Gerador de cobranças indisponível: %', sqlerrm;
  end;
end;
$$;

do $$
begin
  perform cron.schedule('rodatrampo-cobrancas', '30 */4 * * *', 'select private.platform_billing_tick()');
exception when others then
  raise notice 'pg_cron indisponível (%); as cobranças automáticas não serão geradas pelo agendador.', sqlerrm;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Leitura: assinatura da locadora e painel da plataforma
-- -----------------------------------------------------------------------------

create or replace function public.my_subscription()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.profiles;
  t public.tenants;
  s public.platform_settings;
  c public.tenant_charges;
  v_state text;
begin
  select * into p from public.profiles where id = (select auth.uid()) and active;
  if p.tenant_id is null then
    return null;
  end if;
  select * into t from public.tenants where id = p.tenant_id;
  select * into s from public.platform_settings where id = 1;
  select * into c from public.tenant_charges where tenant_id = t.id and status in ('pendente', 'vencida') order by created_at desc limit 1;
  v_state := private.tenant_state(t, s.grace_days);
  return jsonb_build_object(
    'tenant_id', t.id,
    'tenant_name', t.name,
    'state', v_state,
    'has_access', private.tenant_state_allows(v_state),
    'trial_ends_at', t.trial_ends_at,
    'paid_until', t.paid_until,
    'grace_days', s.grace_days,
    'blocks_on', case when t.paid_until is not null then t.paid_until + s.grace_days + 1 end,
    'monthly_price', private.tenant_monthly_price(t, s),
    'price_per_vehicle', coalesce(t.price_per_vehicle, s.price_per_vehicle),
    'billable_vehicles', private.tenant_billable_vehicles(t.id),
    'billing_exempt', t.billing_exempt,
    'suspended_reason', case when t.suspended_at is not null then t.suspended_reason end,
    'payment_instructions', s.payment_instructions,
    'contact_email', s.contact_email,
    'contact_whatsapp', s.contact_whatsapp,
    'is_admin', p.role = 'admin',
    'auto_billing', t.asaas_customer_id is not null,
    'next_due_on', private.platform_next_due(t),
    'charge_days_before', s.charge_days_before,
    'open_charge', case when p.role = 'admin' then private.platform_charge_json(c) end
  );
end;
$$;

create or replace function public.platform_tenant(p_tenant uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.platform_settings;
  t public.tenants;
begin
  perform private.require_platform_admin();
  select * into s from public.platform_settings where id = 1;
  select * into t from public.tenants where id = p_tenant;
  if not found then
    return null;
  end if;
  return to_jsonb(t) || jsonb_build_object(
    'state', private.tenant_state(t, s.grace_days),
    'effective_price', private.tenant_monthly_price(t, s),
    'price_per_vehicle', coalesce(t.price_per_vehicle, s.price_per_vehicle),
    'default_price', s.price_per_vehicle,
    'billable_vehicles', private.tenant_billable_vehicles(t.id),
    'grace_days', s.grace_days,
    'next_due_on', private.platform_next_due(t),
    'counts', jsonb_build_object(
      'vehicles', (select count(*) from public.vehicles v where v.tenant_id = t.id and v.deleted_at is null),
      'drivers', (select count(*) from public.drivers d where d.tenant_id = t.id and d.deleted_at is null),
      'active_rentals', (select count(*) from public.rentals r where r.tenant_id = t.id and r.status = 'ativa'),
      'rentals', (select count(*) from public.rentals r where r.tenant_id = t.id),
      'contracts', (select count(*) from public.contracts c where c.tenant_id = t.id),
      'inspections', (select count(*) from public.inspections i where i.tenant_id = t.id),
      'messages_30d', (select count(*) from public.messages m where m.tenant_id = t.id and m.created_at > now() - interval '30 days'),
      'simulations', (select count(*) from public.rental_simulations rs where rs.tenant_id = t.id)
    ),
    'users', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'email', p.email, 'role', p.role,
                                                           'active', p.active, 'last_sign_in_at', u.last_sign_in_at) order by p.created_at), '[]'::jsonb)
                from public.profiles p left join auth.users u on u.id = p.id where p.tenant_id = t.id),
    'payments', (select coalesce(jsonb_agg(to_jsonb(tp) order by tp.paid_on desc, tp.created_at desc), '[]'::jsonb)
                   from public.tenant_payments tp where tp.tenant_id = t.id),
    'charges', (select coalesce(jsonb_agg(private.platform_charge_json(c) order by c.created_at desc), '[]'::jsonb)
                  from (select * from public.tenant_charges c where c.tenant_id = t.id order by c.created_at desc limit 24) c)
  );
end;
$$;

-- Cobrança em aberto de uma locadora (painel: cancelar quando o pagamento é registrado à parte).
create or replace function public.platform_open_charges(p_tenant uuid)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query select private.platform_charge_json(c) from public.tenant_charges c
                where c.tenant_id = p_tenant and c.status in ('criando', 'pendente', 'vencida', 'erro');
end;
$$;

drop function public.platform_settings_update(numeric, integer, integer, text, text, text);
create function public.platform_settings_update(
  p_price_per_vehicle numeric, p_trial_days integer, p_grace_days integer,
  p_payment_instructions text, p_contact_email text, p_contact_whatsapp text, p_charge_days_before integer default 7
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  update public.platform_settings
     set price_per_vehicle = p_price_per_vehicle, trial_days = p_trial_days, grace_days = p_grace_days,
         payment_instructions = nullif(btrim(p_payment_instructions), ''),
         contact_email = nullif(lower(btrim(p_contact_email)), ''),
         contact_whatsapp = nullif(btrim(p_contact_whatsapp), ''),
         charge_days_before = coalesce(p_charge_days_before, charge_days_before),
         updated_at = now(), updated_by = auth.uid()
   where id = 1;
  perform private.platform_log('platform.settings', null,
    jsonb_build_object('price_per_vehicle', p_price_per_vehicle, 'trial_days', p_trial_days, 'grace_days', p_grace_days,
                       'charge_days_before', p_charge_days_before));
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Permissões
-- -----------------------------------------------------------------------------

revoke all on function
  private.platform_apply_payment(uuid, numeric, date, integer, date, text, text), private.platform_undo_payment(uuid, text),
  private.platform_next_due(public.tenants), private.platform_charge_json(public.tenant_charges),
  private.platform_asaas_method(text), private.platform_try_date(text), private.platform_billing_tick(),
  public.platform_billing_due_tenants(integer), public.platform_billing_charge_prepare(uuid, boolean),
  public.platform_billing_charge_created(uuid, text, text, text, text), public.platform_billing_charge_failed(uuid, text),
  public.platform_billing_charge_cancelled(uuid), public.platform_billing_set_customer(uuid, text),
  public.platform_billing_webhook(text, text, jsonb), public.platform_billing_set_dispatcher(text, text),
  public.platform_open_charges(uuid),
  public.platform_settings_update(numeric, integer, integer, text, text, text, integer)
from public, anon, authenticated;

-- Rotinas do servidor (webhook do Asaas, gerador de cobranças): somente a service role.
grant execute on function
  public.platform_billing_due_tenants(integer), public.platform_billing_charge_prepare(uuid, boolean),
  public.platform_billing_charge_created(uuid, text, text, text, text), public.platform_billing_charge_failed(uuid, text),
  public.platform_billing_charge_cancelled(uuid), public.platform_billing_set_customer(uuid, text),
  public.platform_billing_webhook(text, text, jsonb), public.platform_billing_set_dispatcher(text, text)
to service_role;

grant execute on function
  public.platform_open_charges(uuid),
  public.platform_settings_update(numeric, integer, integer, text, text, text, integer)
to authenticated;

grant execute on all functions in schema public, private to rt_definer;
select private.assign_definer_owner();
