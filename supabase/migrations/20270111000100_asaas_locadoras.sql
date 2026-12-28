-- =============================================================================
-- Recebimentos pelo Asaas da própria locadora
--
-- Cada locadora pode conectar a sua conta do Asaas (chave da API guardada no Supabase Vault,
-- nunca em tabela legível). Com a conta conectada:
--  * mensagens com o campo Pix copia e cola levam um Pix gerado no Asaas para aquela parcela
--    (uma cobrança por parcela, com o valor da mensagem; a aplicação cria a cobrança na hora
--    do envio, porque o banco não chama APIs de forma síncrona);
--  * o webhook do Asaas da locadora (/integracoes/asaas/locadoras/{locadora}) dá baixa
--    automática na parcela quando o Pix é pago (recebimento com multa/juros pela regra do banco);
--  * parcela quitada, cancelada, excluída ou com saldo alterado por outro meio tem a cobrança
--    pendente cancelada no Asaas (fila processada pelo mesmo processador da mensageria).
-- Sem conta conectada, nada muda: o Pix estático da chave cadastrada continua valendo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Funções de dono postgres (leem/gravam o Vault) ficam fora do dono rt_definer
-- -----------------------------------------------------------------------------
create or replace function private.definer_owner_exempt(p_schema text, p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_name like 'platform\_%'
      or (p_schema = 'private' and p_name in (
            'current_app_role', 'has_role', 'is_staff', 'current_tenant_id', 'profile_tenant_id', 'tenant_has_access', 'tenant_exists',
            'is_platform_admin', 'require_platform_admin', 'handle_new_user', 'sync_user_role', 'sync_user_email',
            'guard_profile_update', 'meta_tenant', 'next_tenant_number', 'assign_tenant_number', 'tenant_bootstrap',
            'messaging_tick', 'expense_recurrences_fill_all', 'platform_log', 'tenant_asaas_vault_cleanup'))
      or (p_schema = 'public' and p_name in (
            'contract_register_generated', 'contract_register_signed', 'messaging_set_dispatcher', 'brand_logo_path',
            'tenant_signup', 'tenant_signup_abort', 'my_subscription', 'platform_public_info',
            'asaas_account_connect', 'asaas_account_disconnect', 'asaas_tenant_credentials'))
$$;

-- Baixa automática: o webhook (service role, sem usuário) registra o recebimento pelas mesmas
-- regras da tela. Só funções chamadas pela service role ligam esta marca, e só na transação.
create or replace function private.require_finance()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.has_role('admin', 'gerente') then
    return;
  end if;
  if auth.uid() is null and current_setting('rodatrampo.system_finance', true) = 'on' then
    return;
  end if;
  raise exception 'Apenas administradores e gerentes acessam e registram operações financeiras.' using errcode = '42501';
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. Conta do Asaas da locadora
-- -----------------------------------------------------------------------------
create table public.tenant_asaas_accounts (
  tenant_id           uuid primary key default private.insert_tenant_id() references public.tenants (id) on delete cascade,
  environment         text not null check (environment in ('producao', 'sandbox')),
  account_name        text check (account_name is null or char_length(account_name) <= 200),
  account_document    text check (account_document is null or account_document ~ '^[0-9A-Z]{11,14}$'),
  wallet_id           text check (wallet_id is null or char_length(wallet_id) <= 100),
  key_hint            text check (key_hint is null or char_length(key_hint) <= 8),
  api_key_secret      uuid,
  webhook_id          text check (webhook_id is null or char_length(webhook_id) <= 100),
  webhook_token_hash  text check (webhook_token_hash is null or webhook_token_hash ~ '^[0-9a-f]{64}$'),
  pix_key_ok          boolean not null default false,
  active              boolean not null default false,
  connected_at        timestamptz,
  connected_by        uuid references public.profiles (id) on delete set null,
  last_event_at       timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint tenant_asaas_accounts_active_check
    check (not active or (api_key_secret is not null and webhook_token_hash is not null and connected_at is not null))
);
comment on table public.tenant_asaas_accounts is
  'Conta do Asaas da locadora (Pix por parcela e baixa automática). A chave da API fica no Vault (api_key_secret = id do segredo); '
  'o token do webhook é guardado só como SHA-256. Leitura pela equipe apenas por asaas_account_status().';

create trigger tenant_asaas_accounts_set_updated_at before update on public.tenant_asaas_accounts
  for each row execute function private.set_updated_at();
create trigger tenant_asaas_accounts_audit after insert or update or delete on public.tenant_asaas_accounts
  for each row execute function private.audit_row_change();

-- Locadora excluída: apaga também a chave no Vault.
create or replace function private.tenant_asaas_vault_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.api_key_secret is not null then
    delete from vault.secrets where id = old.api_key_secret;
  end if;
  return old;
end;
$$;
create trigger tenant_asaas_accounts_vault_cleanup after delete on public.tenant_asaas_accounts
  for each row execute function private.tenant_asaas_vault_cleanup();

alter table public.tenant_asaas_accounts enable row level security;
create policy tenant_isolation on public.tenant_asaas_accounts as restrictive for all to authenticated
  using (tenant_id = (select private.current_tenant_id()))
  with check (tenant_id = (select private.current_tenant_id()));
create policy definer_access on public.tenant_asaas_accounts for all to rt_definer using (true) with check (true);
create policy definer_tenant on public.tenant_asaas_accounts as restrictive for all to rt_definer
  using (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
  with check (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null));
revoke all on public.tenant_asaas_accounts from anon, authenticated;
grant select, insert, update, delete on public.tenant_asaas_accounts to rt_definer;

-- Clientes (motoristas) criados no Asaas da locadora.
create table public.asaas_customers (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null default private.insert_tenant_id() references public.tenants (id) on delete cascade,
  driver_id    uuid not null references public.drivers (id) on delete cascade,
  environment  text not null check (environment in ('producao', 'sandbox')),
  external_id  text not null check (char_length(external_id) <= 100),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint asaas_customers_driver_key unique (tenant_id, driver_id, environment)
);
comment on table public.asaas_customers is 'Cliente do Asaas de cada motorista (por locadora e ambiente). Operado só pelo servidor.';
create index asaas_customers_driver_idx on public.asaas_customers (driver_id);
create trigger asaas_customers_set_updated_at before update on public.asaas_customers
  for each row execute function private.set_updated_at();

alter table public.asaas_customers enable row level security;
create policy tenant_isolation on public.asaas_customers as restrictive for all to authenticated
  using (tenant_id = (select private.current_tenant_id()))
  with check (tenant_id = (select private.current_tenant_id()));
create policy definer_access on public.asaas_customers for all to rt_definer using (true) with check (true);
create policy definer_tenant on public.asaas_customers as restrictive for all to rt_definer
  using (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
  with check (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null));
revoke all on public.asaas_customers from anon, authenticated;
grant select, insert, update, delete on public.asaas_customers to rt_definer;

-- -----------------------------------------------------------------------------
-- 2. Cobranças das parcelas no Asaas
-- -----------------------------------------------------------------------------
create table public.receivable_charges (
  id                   uuid primary key default gen_random_uuid(),
  tenant_id            uuid not null default private.insert_tenant_id() references public.tenants (id) on delete cascade,
  receivable_id        uuid references public.receivables (id) on delete set null,
  driver_id            uuid references public.drivers (id) on delete set null,
  provider             text not null default 'asaas' check (provider in ('asaas')),
  environment          text not null check (environment in ('producao', 'sandbox')),
  external_id          text check (external_id is null or char_length(external_id) <= 100),
  value                numeric(14, 2) not null check (value > 0),
  due_date             date not null,
  status               text not null default 'pendente' check (status in ('pendente', 'paga', 'cancelada', 'estornada')),
  pix_payload          text check (pix_payload is null or char_length(pix_payload) between 20 and 512),
  pix_expires_at       timestamptz,
  invoice_url          text check (invoice_url is null or char_length(invoice_url) <= 500),
  paid_at              timestamptz,
  paid_amount          numeric(14, 2),
  payment_id           uuid references public.payments (id) on delete set null,
  note                 text check (note is null or char_length(note) <= 500),
  cancel_requested_at  timestamptz,
  cancel_attempts      integer not null default 0,
  cancel_error         text check (cancel_error is null or char_length(cancel_error) <= 300),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
comment on table public.receivable_charges is
  'Cobrança Pix de uma parcela na conta do Asaas da locadora (uma pendente por parcela). Valor = o pedido na mensagem; '
  'a baixa acontece pelo webhook. cancel_requested_at: parcela mudou por outro meio, cancelar no Asaas.';
create unique index receivable_charges_pending_key on public.receivable_charges (receivable_id) where status = 'pendente';
create unique index receivable_charges_external_key on public.receivable_charges (tenant_id, environment, external_id) where external_id is not null;
create index receivable_charges_tenant_idx on public.receivable_charges (tenant_id, created_at desc);
create index receivable_charges_cancel_idx on public.receivable_charges (cancel_requested_at) where status = 'pendente' and cancel_requested_at is not null;

create trigger receivable_charges_set_updated_at before update on public.receivable_charges
  for each row execute function private.set_updated_at();
create trigger receivable_charges_audit after insert or update or delete on public.receivable_charges
  for each row execute function private.audit_row_change();

alter table public.receivable_charges enable row level security;
create policy receivable_charges_select_finance on public.receivable_charges for select to authenticated
  using (private.has_role('admin', 'gerente'));
create policy tenant_isolation on public.receivable_charges as restrictive for all to authenticated
  using (tenant_id = (select private.current_tenant_id()))
  with check (tenant_id = (select private.current_tenant_id()));
create policy definer_access on public.receivable_charges for all to rt_definer using (true) with check (true);
create policy definer_tenant on public.receivable_charges as restrictive for all to rt_definer
  using (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
  with check (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null));
revoke all on public.receivable_charges from anon;
revoke insert, update, delete, truncate on public.receivable_charges from authenticated;
grant select, insert, update, delete on public.receivable_charges to rt_definer;

-- Eventos do webhook já processados (o Asaas entrega "pelo menos uma vez").
create table private.asaas_tenant_events (
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  event_id     text not null,
  event        text not null,
  payment_id   text,
  outcome      text,
  received_at  timestamptz not null default now(),
  primary key (tenant_id, event_id)
);
grant select, insert, update on private.asaas_tenant_events to rt_definer;

-- Parcela quitada/cancelada/excluída ou com saldo alterado por outro meio: cancelar a cobrança pendente.
create or replace function private.receivable_charge_invalidate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.receivable_charges set cancel_requested_at = coalesce(cancel_requested_at, now())
     where receivable_id = old.id and status = 'pendente';
    return old;
  end if;
  if new.balance_amount is distinct from old.balance_amount or new.status not in ('em_aberto', 'parcialmente_pago') then
    update public.receivable_charges set cancel_requested_at = coalesce(cancel_requested_at, now())
     where receivable_id = new.id and status = 'pendente';
  end if;
  return new;
end;
$$;
create trigger receivables_charge_invalidate after update on public.receivables
  for each row execute function private.receivable_charge_invalidate();
create trigger receivables_charge_invalidate_delete before delete on public.receivables
  for each row execute function private.receivable_charge_invalidate();

-- -----------------------------------------------------------------------------
-- 3. Conectar, consultar e desconectar (tela Configurações > Recebimentos pelo Asaas)
-- -----------------------------------------------------------------------------
create or replace function private.asaas_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.tenant_asaas_accounts a where a.active and a.tenant_id = private.current_tenant_id());
$$;

create or replace function public.asaas_account_status()
returns table (
  connected boolean, environment text, account_name text, account_document text, wallet_id text, key_hint text,
  pix_key_ok boolean, connected_at timestamptz, last_event_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_finance();
  return query
  select a.active, a.environment, a.account_name, a.account_document, a.wallet_id, a.key_hint, a.pix_key_ok, a.connected_at, a.last_event_at
    from public.tenant_asaas_accounts a
   where a.tenant_id = private.current_tenant_id();
end;
$$;

-- Grava a conta conferida pela aplicação (a chave foi testada na API e o webhook já foi criado lá).
create or replace function public.asaas_account_connect(
  p_api_key text, p_environment text, p_account_name text, p_account_document text, p_wallet_id text,
  p_webhook_id text, p_webhook_token_hash text, p_pix_key_ok boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.current_tenant_id();
  v_secret uuid;
  v_name text;
begin
  if v_tenant is null or not private.has_role('admin') then
    raise exception 'Somente o administrador da locadora conecta o Asaas.' using errcode = '42501';
  end if;
  if p_api_key is null or length(p_api_key) > 420 or p_api_key !~ '^\$aact_[A-Za-z0-9_$:.=+/-]{20,}$' then
    raise exception 'Chave da API do Asaas inválida.' using errcode = '22023';
  end if;
  if p_environment not in ('producao', 'sandbox') or p_webhook_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Dados da conexão inválidos.' using errcode = '22023';
  end if;
  v_name := 'asaas_api_key_' || v_tenant;

  select a.api_key_secret into v_secret from public.tenant_asaas_accounts a where a.tenant_id = v_tenant;
  if v_secret is null then
    select s.id into v_secret from vault.secrets s where s.name = v_name;
  end if;
  if v_secret is null then
    v_secret := vault.create_secret(p_api_key, v_name, 'Chave da API do Asaas da locadora (Rodatrampo)');
  else
    perform vault.update_secret(v_secret, p_api_key, v_name, 'Chave da API do Asaas da locadora (Rodatrampo)');
  end if;

  insert into public.tenant_asaas_accounts (tenant_id, environment, account_name, account_document, wallet_id, key_hint, api_key_secret,
                                            webhook_id, webhook_token_hash, pix_key_ok, active, connected_at, connected_by)
  values (v_tenant, p_environment, nullif(btrim(p_account_name), ''), nullif(upper(regexp_replace(coalesce(p_account_document, ''), '[^0-9A-Za-z]', '', 'g')), ''),
          nullif(btrim(p_wallet_id), ''), right(p_api_key, 4), v_secret, nullif(btrim(p_webhook_id), ''), p_webhook_token_hash,
          coalesce(p_pix_key_ok, false), true, now(), auth.uid())
  on conflict (tenant_id) do update
     set environment = excluded.environment, account_name = excluded.account_name, account_document = excluded.account_document,
         wallet_id = excluded.wallet_id, key_hint = excluded.key_hint, api_key_secret = excluded.api_key_secret,
         webhook_id = excluded.webhook_id, webhook_token_hash = excluded.webhook_token_hash, pix_key_ok = excluded.pix_key_ok,
         active = true, connected_at = now(), connected_by = auth.uid();
end;
$$;

-- Desliga a integração e apaga a chave do Vault (a aplicação cancela as cobranças pendentes antes).
create or replace function public.asaas_account_disconnect()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.current_tenant_id();
  v_secret uuid;
begin
  if v_tenant is null or not private.has_role('admin') then
    raise exception 'Somente o administrador da locadora desconecta o Asaas.' using errcode = '42501';
  end if;
  select a.api_key_secret into v_secret from public.tenant_asaas_accounts a where a.tenant_id = v_tenant;
  update public.tenant_asaas_accounts
     set active = false, api_key_secret = null, webhook_id = null, webhook_token_hash = null, key_hint = null
   where tenant_id = v_tenant;
  if v_secret is not null then
    delete from vault.secrets where id = v_secret;
  end if;
end;
$$;

-- Chave da locadora para o servidor (service role): criar cobranças, conferir o webhook.
create or replace function public.asaas_tenant_credentials(p_tenant uuid)
returns table (api_key text, environment text, webhook_token_hash text, active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.decrypted_secret, a.environment, a.webhook_token_hash, a.active and private.tenant_has_access(a.tenant_id)
    from public.tenant_asaas_accounts a
    left join vault.decrypted_secrets s on s.id = a.api_key_secret
   where a.tenant_id = p_tenant;
$$;

-- -----------------------------------------------------------------------------
-- 4. Pix das mensagens: cobrança do Asaas quando a locadora está conectada
-- -----------------------------------------------------------------------------
alter table public.message_pix
  alter column code drop not null,
  drop constraint message_pix_code_check,
  add constraint message_pix_code_check check (code is null or char_length(code) between 20 and 512),
  add column receivable_id uuid references public.receivables (id) on delete set null,
  add column provider text not null default 'estatico' check (provider in ('estatico', 'asaas')),
  add column charge_id uuid references public.receivable_charges (id) on delete set null,
  add column charge_due date,
  add column note text check (note is null or char_length(note) <= 300);
comment on column public.message_pix.provider is
  'estatico = Pix da chave cadastrada; asaas = cobrança do Asaas da parcela (charge_id preenchido na hora do envio).';

drop function if exists public.pix_link(uuid);
create function public.pix_link(p_id uuid)
returns table (code text, amount numeric, label text, company text, due_date date, invoice_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.code, p.amount, p.label, p.company, p.due_date, c.invoice_url
    from public.message_pix p
    left join public.receivable_charges c on c.id = p.charge_id and c.status = 'pendente'
   where p.message_id = p_id and p.expires_at > now() and p.code is not null
$$;
comment on function public.pix_link(uuid) is 'Pix copia e cola de uma mensagem (página pública /pix/{id}); nada depois de 30 dias.';

-- Campos internos novos: parcela do Pix e vencimento da cobrança (hoje, para parcela vencida).
create or replace function private.message_values(p_driver uuid, p_receivable uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d public.drivers;
  r record;
  n record;
  o record;
  rc record;
  v_late jsonb;
  v_updated numeric;
  v_pix_amount numeric;
  v_pix text;
  v_company text;
  v_today date := private.today_br();
begin
  select * into d from public.drivers where id = p_driver;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) into v_company from public.company_settings where id = 1;
  select rt.number, v.plate into r
    from public.rentals rt join public.vehicles v on v.id = rt.vehicle_id
   where rt.driver_id = p_driver and rt.status not in ('encerrada', 'cancelada')
   order by (rt.status = 'ativa') desc, rt.start_date desc limit 1;
  select rc2.id, rc2.due_date, rc2.balance_amount into n
    from public.receivables rc2
   where rc2.driver_id = p_driver and rc2.status in ('em_aberto', 'parcialmente_pago') and rc2.due_date >= v_today
   order by rc2.due_date limit 1;
  select count(*)::integer as qty, coalesce(sum(rc2.balance_amount), 0) as total into o
    from public.receivables rc2
   where rc2.driver_id = p_driver and rc2.status in ('em_aberto', 'parcialmente_pago') and rc2.due_date < v_today;

  select x.id, x.installment_number, x.due_date, x.balance_amount, rt.number as rental_number, v.plate
    into rc
    from public.receivables x
    join public.rentals rt on rt.id = x.rental_id
    join public.vehicles v on v.id = x.vehicle_id
   where x.id = coalesce(p_receivable, n.id);
  if rc.id is not null then
    v_late := private.receivable_late_calc(rc.id, v_today);
    v_updated := rc.balance_amount + coalesce((v_late ->> 'fine')::numeric, 0) + coalesce((v_late ->> 'interest')::numeric, 0);
    v_pix_amount := case when p_receivable is not null then v_updated else rc.balance_amount end;
    v_pix := private.company_pix(v_pix_amount, 'RT' || lpad(rc.rental_number::text, 6, '0') || 'P' || lpad(rc.installment_number::text, 4, '0'));
  else
    v_pix := private.company_pix(null, null);
  end if;

  return jsonb_build_object(
    'motorista.nome', coalesce(d.full_name, '—'),
    'motorista.primeiro_nome', coalesce(split_part(btrim(d.full_name), ' ', 1), '—'),
    'empresa.nome', coalesce(v_company, '—'),
    'locacao.numero', case
      when p_receivable is not null and rc.rental_number is not null then 'LOC-' || lpad(rc.rental_number::text, 6, '0')
      when r.number is null then '—' else 'LOC-' || lpad(r.number::text, 6, '0') end,
    'veiculo.placa', coalesce(case when p_receivable is not null then rc.plate end, r.plate, '—'),
    'parcela.proximo_vencimento', coalesce(to_char(n.due_date, 'DD/MM/YYYY'), '—'),
    'parcela.proximo_valor', case when n.balance_amount is null then '—' else 'R$ ' || private.fmt_money(n.balance_amount) end,
    'divida.total_vencido', 'R$ ' || private.fmt_money(o.total),
    'divida.parcelas_vencidas', o.qty::text,
    'parcela.numero', coalesce(rc.installment_number::text, '—'),
    'parcela.valor', case when rc.id is null then '—' else 'R$ ' || private.fmt_money(rc.balance_amount) end,
    'parcela.vencimento', coalesce(to_char(rc.due_date, 'DD/MM/YYYY'), '—'),
    'parcela.valor_atualizado', case when rc.id is null then '—' else 'R$ ' || private.fmt_money(v_updated) end,
    'pix.copia_cola', coalesce(v_pix, '—'),
    '_pix_amount', case when rc.id is not null then v_pix_amount end,
    '_pix_due', rc.due_date,
    '_pix_receivable', rc.id,
    '_pix_charge_due', case when rc.id is null then null else greatest(rc.due_date, v_today) end,
    '_pix_label', case when rc.id is null then null
                       else 'Parcela nº ' || rc.installment_number || ' · LOC-' || lpad(rc.rental_number::text, 6, '0') end,
    '_company', v_company
  );
end;
$$;

create or replace function private.message_enqueue(
  p_template uuid, p_driver uuid, p_fixed jsonb, p_receivable uuid, p_dispatch uuid, p_created_by uuid, p_automation text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.message_templates;
  d public.drivers;
  v_vals jsonb;
  v_params jsonb := '[]';
  v_phone text;
  v_reason text;
  v_asaas boolean;
  v_id uuid := gen_random_uuid();
  v_now timestamptz := now();
  i integer;
begin
  select * into t from public.message_templates where id = p_template;
  select * into d from public.drivers where id = p_driver;
  v_vals := private.message_values(d.id, p_receivable);
  for i in 1..jsonb_array_length(t.variables) loop
    v_params := v_params || to_jsonb(coalesce(nullif(btrim(
      case when t.variables ->> (i - 1) = 'livre' then p_fixed ->> i::text else v_vals ->> (t.variables ->> (i - 1)) end
    ), ''), '—'));
  end loop;
  -- Com o Asaas conectado, o Pix da parcela vem de uma cobrança criada no envio (valor > 0 e parcela conhecida).
  v_asaas := t.pix_button and private.asaas_active() and (v_vals ->> '_pix_receivable') is not null
             and coalesce((v_vals ->> '_pix_amount')::numeric, 0) > 0;
  v_phone := private.driver_whatsapp(d);
  v_reason := case
    when not t.active then 'O modelo de mensagem foi desativado.'
    when d.whatsapp_opt_out_at is not null then 'O motorista pediu para não receber mensagens.'
    when d.status = 'bloqueado' then 'Motorista bloqueado.'
    when v_phone is null then 'Motorista sem WhatsApp ou celular cadastrado.'
    when t.pix_button and v_vals ->> 'pix.copia_cola' = '—' and not v_asaas
      then 'A locadora não tem chave Pix cadastrada (Configurações > Empresa).'
  end;
  insert into public.messages (id, dispatch_id, driver_id, direction, phone, kind, template_id, template_name, language, params, body,
                               status, scheduled_for, failed_at, error, created_by, receivable_id, automation)
  values (v_id, p_dispatch, d.id, 'saida', v_phone, 'modelo', t.id, t.meta_name, t.language, v_params,
          private.message_render(t.body, v_params), case when v_reason is null then 'pendente' else 'falhou' end::public.message_status,
          v_now, case when v_reason is not null then v_now end, v_reason, p_created_by, p_receivable, p_automation);
  if t.pix_button and v_reason is null then
    insert into public.message_pix (message_id, code, amount, label, company, due_date, receivable_id, charge_due, provider)
    values (v_id, nullif(v_vals ->> 'pix.copia_cola', '—'), (v_vals ->> '_pix_amount')::numeric, v_vals ->> '_pix_label',
            v_vals ->> '_company', (v_vals ->> '_pix_due')::date, (v_vals ->> '_pix_receivable')::uuid,
            (v_vals ->> '_pix_charge_due')::date, case when v_asaas then 'asaas' else 'estatico' end);
  end if;
  return v_id;
end;
$$;

-- Envio (servidor): troca o Pix estático pelo da cobrança do Asaas, no texto e no botão.
create or replace function public.messaging_pix_resolve(p_message uuid, p_charge uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.messages;
  t public.message_templates;
  c public.receivable_charges;
  v_params jsonb;
  i integer;
begin
  select * into m from public.messages where id = p_message for update;
  select * into c from public.receivable_charges where id = p_charge;
  if m.id is null or c.id is null or c.pix_payload is null then
    raise exception 'Mensagem ou cobrança não encontrada.' using errcode = 'P0002';
  end if;
  select * into t from public.message_templates where id = m.template_id;
  v_params := m.params;
  for i in 0..coalesce(jsonb_array_length(t.variables), 0) - 1 loop
    if t.variables ->> i = 'pix.copia_cola' then
      v_params := jsonb_set(v_params, array[i::text], to_jsonb(c.pix_payload));
    end if;
  end loop;
  update public.messages set params = v_params, body = private.message_render(t.body, v_params) where id = m.id;
  update public.message_pix set code = c.pix_payload, amount = c.value, provider = 'asaas', charge_id = c.id, note = null
   where message_id = m.id;
  return v_params;
end;
$$;

-- Envio (servidor): o Asaas falhou; segue o Pix estático (se houver) e registra o motivo.
create or replace function public.messaging_pix_fallback(p_message uuid, p_note text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  update public.message_pix set provider = 'estatico', note = left(coalesce(p_note, 'Falha no Asaas.'), 300)
   where message_id = p_message
  returning code into v_code;
  return v_code is not null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Webhook do Asaas da locadora: baixa automática
-- -----------------------------------------------------------------------------
create or replace function public.asaas_charge_webhook(p_tenant uuid, p_event_id text, p_event text, p_payment jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.receivable_charges;
  rc public.receivables;
  v_rows integer;
  v_paid numeric;
  v_date date;
  v_late jsonb;
  v_surcharge numeric;
  v_fine numeric;
  v_payment uuid;
  v_outcome text;
begin
  perform set_config('app.tenant_id', p_tenant::text, true);
  insert into private.asaas_tenant_events (tenant_id, event_id, event, payment_id)
  values (p_tenant, p_event_id, p_event, p_payment ->> 'id')
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return 'repetido';
  end if;
  update public.tenant_asaas_accounts set last_event_at = now() where tenant_id = p_tenant;

  select * into c from public.receivable_charges
   where tenant_id = p_tenant and external_id = p_payment ->> 'id' for update;
  if not found then
    v_outcome := 'ignorado';
  elsif p_event in ('PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED') then
    if c.status = 'paga' then
      v_outcome := 'repetido';
    else
      v_paid := round(nullif(p_payment ->> 'value', '')::numeric, 2);
      v_date := least(coalesce(nullif(p_payment ->> 'paymentDate', '')::date, nullif(p_payment ->> 'clientPaymentDate', '')::date,
                               private.today_br()), private.today_br());
      update public.receivable_charges
         set status = 'paga', paid_at = now(), paid_amount = v_paid, cancel_requested_at = null
       where id = c.id;
      select * into rc from public.receivables where id = c.receivable_id for update;
      if rc.id is null or rc.status not in ('em_aberto', 'parcialmente_pago') or coalesce(v_paid, 0) <= 0 then
        update public.receivable_charges
           set note = 'Pago no Asaas com a parcela já fora de aberto: confira e, se for o caso, devolva o valor ao motorista.'
         where id = c.id;
        v_outcome := 'sem_parcela';
      else
        -- O que passar do saldo é multa (até o valor da regra) e o resto juros: quitado pelo valor cobrado.
        v_late := private.receivable_late_calc(rc.id, v_date);
        v_surcharge := greatest(0, v_paid - rc.balance_amount);
        v_fine := least(coalesce((v_late ->> 'fine')::numeric, 0), v_surcharge);
        begin
          perform set_config('rodatrampo.system_finance', 'on', true);
          v_payment := public.receivable_pay(rc.id, v_date, v_paid, 'pix', 'Asaas ' || (p_payment ->> 'id'),
                                             'Baixa automática: Pix recebido pelo Asaas.', v_fine, v_surcharge - v_fine, 0, null);
          perform set_config('rodatrampo.system_finance', 'off', true);
          update public.receivable_charges set payment_id = v_payment where id = c.id;
          v_outcome := 'baixado';
        exception when others then
          perform set_config('rodatrampo.system_finance', 'off', true);
          update public.receivable_charges
             set note = left('Pago no Asaas, mas a baixa automática falhou: ' || sqlerrm || ' Registre o recebimento no financeiro.', 500)
           where id = c.id;
          v_outcome := 'erro_baixa';
        end;
      end if;
    end if;
  elsif p_event = 'PAYMENT_DELETED' then
    if c.status = 'pendente' then
      update public.receivable_charges set status = 'cancelada', cancel_requested_at = null where id = c.id;
    end if;
    v_outcome := 'cancelada';
  elsif p_event in ('PAYMENT_REFUNDED', 'PAYMENT_PARTIALLY_REFUNDED', 'PAYMENT_RECEIVED_IN_CASH_UNDONE', 'PAYMENT_CHARGEBACK_REQUESTED') then
    update public.receivable_charges
       set status = case when status = 'paga' then 'estornada' else status end,
           note = 'Estorno ou contestação no Asaas: estorne o recebimento no financeiro, se ainda não fez.'
     where id = c.id;
    v_outcome := 'estornada';
  else
    v_outcome := 'ignorado';
  end if;

  update private.asaas_tenant_events set outcome = v_outcome where tenant_id = p_tenant and event_id = p_event_id;
  return v_outcome;
end;
$$;
comment on function public.asaas_charge_webhook(uuid, text, text, jsonb) is
  'Evento do webhook do Asaas de uma locadora (service role). Pix recebido → recebimento na parcela (baixa automática).';

-- -----------------------------------------------------------------------------
-- 6. Agendador: também chama o processador quando há cobranças a cancelar no Asaas
-- -----------------------------------------------------------------------------
create or replace function private.messaging_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_url text;
  v_secret text;
begin
  for d in
    select ds.id, ds.tenant_id from public.message_dispatches ds
     where ds.status = 'ativa' and ds.next_run_at <= now() and private.tenant_has_access(ds.tenant_id)
     order by ds.next_run_at limit 50
  loop
    perform set_config('app.tenant_id', d.tenant_id::text, true);
    perform private.dispatch_materialize(d.id);
  end loop;
  for d in
    select ma.tenant_id from public.message_automations ma
     where ma.kind = 'parcela_vencida' and ma.active and private.tenant_has_access(ma.tenant_id)
  loop
    perform set_config('app.tenant_id', d.tenant_id::text, true);
    begin
      perform private.overdue_reminders_run();
    exception when others then
      raise notice 'Cobrança automática da locadora % falhou: %', d.tenant_id, sqlerrm;
    end;
  end loop;
  perform set_config('app.tenant_id', '', true);
  if not exists (select 1 from public.messages where status = 'pendente' and scheduled_for <= now())
     and not exists (select 1 from public.receivable_charges
                      where status = 'pendente' and cancel_requested_at is not null and cancel_attempts < 5) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'vetta_messaging_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'vetta_messaging_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  begin
    perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-vetta-cron', v_secret),
                          body := '{}'::jsonb, timeout_milliseconds := 55000);
  exception when others then
    raise notice 'Processador de mensagens indisponível: %', sqlerrm;
  end;
end;
$$;

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------
revoke all on function
  private.asaas_active(), private.receivable_charge_invalidate(), private.tenant_asaas_vault_cleanup()
from public;
revoke all on function public.asaas_account_status() from public, anon;
grant execute on function public.asaas_account_status() to authenticated;
revoke all on function public.asaas_account_connect(text, text, text, text, text, text, text, boolean), public.asaas_account_disconnect()
from public, anon;
grant execute on function public.asaas_account_connect(text, text, text, text, text, text, text, boolean), public.asaas_account_disconnect()
to authenticated;
revoke all on function
  public.asaas_tenant_credentials(uuid), public.asaas_charge_webhook(uuid, text, text, jsonb),
  public.messaging_pix_resolve(uuid, uuid), public.messaging_pix_fallback(uuid, text)
from public, anon, authenticated;
grant execute on function
  public.asaas_tenant_credentials(uuid), public.asaas_charge_webhook(uuid, text, text, jsonb),
  public.messaging_pix_resolve(uuid, uuid), public.messaging_pix_fallback(uuid, text)
to service_role;
revoke all on function public.pix_link(uuid) from public;
grant execute on function public.pix_link(uuid) to anon, authenticated, service_role;

select private.assign_definer_owner();
