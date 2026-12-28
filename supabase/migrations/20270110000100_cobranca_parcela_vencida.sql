-- =============================================================================
-- Pix copia e cola nas mensagens e cobrança automática de parcela vencida
--
-- 1) Pix "copia e cola" (BR Code estático do Banco Central) gerado a partir da chave Pix da
--    locadora (Configurações > Empresa), com o valor da parcela da mensagem.
-- 2) Novos campos de modelo: parcela.numero, parcela.valor, parcela.vencimento,
--    parcela.valor_atualizado (com multa e juros do contrato) e pix.copia_cola.
--    "Parcela da mensagem" = a parcela vencida (cobrança automática) ou a próxima a vencer (disparos).
-- 3) Modelo com pix.copia_cola ganha o botão "Copiar código Pix" (link para /pix/{id da mensagem}),
--    com os dados guardados em message_pix (sem dados pessoais do motorista).
-- 4) Cobrança automática (message_automations): X horas depois da meia-noite que encerra o dia do
--    vencimento, uma única mensagem por parcela, só se ela continuar em aberto.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Pix copia e cola (BR Code, Manual de Padrões para Iniciação do Pix)
-- -----------------------------------------------------------------------------

-- Texto em ASCII maiúsculo, sem acentos nem símbolos, com no máximo p_max caracteres.
create or replace function private.pix_ascii(p_text text, p_max integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(btrim(regexp_replace(regexp_replace(
    translate(upper(coalesce(p_text, '')), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'AAAAAEEEEIIIIOOOOOUUUUCN'),
    '[^A-Z0-9 ]', '', 'g'), '\s+', ' ', 'g')), p_max)
$$;

-- Campo EMV: identificador + tamanho (2 dígitos) + valor.
create or replace function private.pix_field(p_id text, p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select p_id || lpad(char_length(p_value)::text, 2, '0') || p_value
$$;

-- CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF), em 4 dígitos hexadecimais maiúsculos.
create or replace function private.pix_crc16(p_payload text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_bytes bytea := convert_to(p_payload, 'UTF8');
  v_crc integer := 65535;
  i integer;
  j integer;
begin
  for i in 0..length(v_bytes) - 1 loop
    v_crc := v_crc # (get_byte(v_bytes, i) << 8);
    for j in 1..8 loop
      if (v_crc & 32768) <> 0 then
        v_crc := ((v_crc << 1) # 4129) & 65535;
      else
        v_crc := (v_crc << 1) & 65535;
      end if;
    end loop;
  end loop;
  return upper(lpad(to_hex(v_crc), 4, '0'));
end;
$$;

-- Chave Pix no formato do BR Code: CPF/CNPJ só com dígitos (CNPJ alfanumérico em maiúsculas),
-- telefone em +55..., e-mail e chave aleatória em minúsculas.
create or replace function private.pix_key_normalized(p_type text, p_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_type
    when 'cpf' then regexp_replace(p_key, '\D', '', 'g')
    when 'cnpj' then upper(regexp_replace(p_key, '[^0-9A-Za-z]', '', 'g'))
    when 'telefone' then '+' || case when regexp_replace(p_key, '\D', '', 'g') ~ '^55[1-9][0-9]{9,10}$'
                                     then regexp_replace(p_key, '\D', '', 'g')
                                     else '55' || regexp_replace(p_key, '\D', '', 'g') end
    else lower(btrim(p_key))
  end
$$;

-- BR Code estático. Sem valor (nulo ou zero) o pagador digita o valor no app do banco.
create or replace function private.pix_brcode(p_key_type text, p_key text, p_name text, p_city text, p_amount numeric, p_txid text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text := private.pix_key_normalized(p_key_type, p_key);
  v_name text := coalesce(nullif(private.pix_ascii(p_name, 25), ''), 'RECEBEDOR');
  v_city text := coalesce(nullif(private.pix_ascii(p_city, 15), ''), 'BRASIL');
  v_txid text := coalesce(nullif(left(regexp_replace(coalesce(p_txid, ''), '[^A-Za-z0-9]', '', 'g'), 25), ''), '***');
  v_payload text;
begin
  if v_key is null or v_key = '' or v_key = '+55' then
    return null;
  end if;
  v_payload := private.pix_field('00', '01')
    || private.pix_field('26', private.pix_field('00', 'br.gov.bcb.pix') || private.pix_field('01', v_key))
    || private.pix_field('52', '0000')
    || private.pix_field('53', '986')
    || case when coalesce(p_amount, 0) > 0 then private.pix_field('54', to_char(round(p_amount, 2), 'FM9999999990.00')) else '' end
    || private.pix_field('58', 'BR')
    || private.pix_field('59', v_name)
    || private.pix_field('60', v_city)
    || private.pix_field('62', private.pix_field('05', v_txid))
    || '6304';
  return v_payload || private.pix_crc16(v_payload);
end;
$$;

-- Pix da locadora em uso (RLS do tenant), ou null sem chave cadastrada.
create or replace function private.company_pix(p_amount numeric, p_txid text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select private.pix_brcode(cs.pix_key_type, cs.pix_key,
           coalesce(nullif(btrim(cs.bank_holder_name), ''), nullif(btrim(cs.trade_name), ''), cs.legal_name),
           cs.address_city, p_amount, p_txid)
    from public.company_settings cs where cs.id = 1 and cs.pix_key is not null
$$;

-- -----------------------------------------------------------------------------
-- 2. Multa e juros: a mesma regra da tela de recebimento, sem exigir usuário
--    (o agendador também calcula o valor atualizado).
-- -----------------------------------------------------------------------------
create or replace function private.receivable_late_calc(p_receivable uuid, p_paid_on date)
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

create or replace function public.receivable_late_charges(p_receivable uuid, p_paid_on date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_finance();
  return private.receivable_late_calc(p_receivable, p_paid_on);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Campos dos modelos
-- -----------------------------------------------------------------------------
create or replace function private.message_variable_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['livre', 'motorista.nome', 'motorista.primeiro_nome', 'empresa.nome', 'locacao.numero', 'veiculo.placa',
               'parcela.proximo_vencimento', 'parcela.proximo_valor', 'divida.total_vencido', 'divida.parcelas_vencidas',
               'parcela.numero', 'parcela.valor', 'parcela.vencimento', 'parcela.valor_atualizado', 'pix.copia_cola'];
$$;

-- Modelo que usa o Pix ganha o botão "Copiar código Pix" (link com o id da mensagem).
alter table public.message_templates
  add column pix_button boolean generated always as (variables ? 'pix.copia_cola') stored;
comment on column public.message_templates.pix_button is
  'Modelo com pix.copia_cola: na Meta tem o botão de link "Copiar código Pix" ({site}/pix/{{1}}, {{1}} = id da mensagem).';

-- Valores dos campos para um motorista. Com p_receivable, os campos "parcela.*", o Pix, a locação e a
-- placa são os dessa parcela; sem ela, os da próxima parcela em aberto. Chaves iniciadas por "_" são
-- de uso interno (dados do botão do Pix), nunca campos de modelo.
drop function if exists private.message_values(uuid);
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

  -- Parcela da mensagem: a informada (cobrança automática) ou a próxima em aberto.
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
    '_pix_label', case when rc.id is null then null
                       else 'Parcela nº ' || rc.installment_number || ' · LOC-' || lpad(rc.rental_number::text, 6, '0') end,
    '_company', v_company
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Dados do botão "Copiar código Pix" (página pública /pix/{id da mensagem})
-- -----------------------------------------------------------------------------
create table public.message_pix (
  message_id  uuid primary key references public.messages (id) on delete cascade,
  tenant_id   uuid not null default private.insert_tenant_id() references public.tenants (id) on delete cascade,
  code        text not null check (char_length(code) between 20 and 512),
  amount      numeric(14, 2) check (amount is null or amount > 0),
  label       text check (label is null or char_length(label) <= 120),
  company     text check (company is null or char_length(company) <= 200),
  due_date    date,
  expires_at  timestamptz not null default now() + interval '30 days',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.message_pix is
  'Pix copia e cola de cada mensagem com o botão "Copiar código Pix". Sem dados pessoais do motorista; expira em 30 dias.';
create index message_pix_tenant_idx on public.message_pix (tenant_id);

create trigger message_pix_set_updated_at before update on public.message_pix
  for each row execute function private.set_updated_at();

alter table public.message_pix enable row level security;
create policy message_pix_select_staff on public.message_pix for select to authenticated using (private.is_staff());
create policy tenant_isolation on public.message_pix as restrictive for all to authenticated
  using (tenant_id = (select private.current_tenant_id()))
  with check (tenant_id = (select private.current_tenant_id()));
create policy definer_access on public.message_pix for all to rt_definer using (true) with check (true);
create policy definer_tenant on public.message_pix as restrictive for all to rt_definer
  using (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
  with check (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null));
revoke all on public.message_pix from anon;
revoke insert, update, delete, truncate on public.message_pix from authenticated;
grant select, insert, update, delete on public.message_pix to rt_definer;

-- Leitura pública pelo id da mensagem (UUID aleatório): só o necessário para pagar.
create or replace function public.pix_link(p_id uuid)
returns table (code text, amount numeric, label text, company text, due_date date)
language sql
stable
security definer
set search_path = ''
as $$
  select p.code, p.amount, p.label, p.company, p.due_date
    from public.message_pix p
   where p.message_id = p_id and p.expires_at > now()
$$;
comment on function public.pix_link(uuid) is 'Pix copia e cola de uma mensagem (página pública /pix/{id}); nada depois de 30 dias.';

-- -----------------------------------------------------------------------------
-- 5. Mensagens: vínculo com a parcela da cobrança automática
-- -----------------------------------------------------------------------------
alter table public.messages
  add column receivable_id uuid references public.receivables (id) on delete set null,
  add column automation text check (automation is null or automation in ('parcela_vencida'));
comment on column public.messages.automation is 'Origem automática da mensagem (parcela_vencida = cobrança de parcela vencida).';
create unique index messages_automation_once on public.messages (receivable_id, automation) where automation is not null;

-- Uma mensagem de modelo para um motorista: valores, motivo de não envio e dados do botão do Pix.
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
  v_phone := private.driver_whatsapp(d);
  v_reason := case
    when not t.active then 'O modelo de mensagem foi desativado.'
    when d.whatsapp_opt_out_at is not null then 'O motorista pediu para não receber mensagens.'
    when d.status = 'bloqueado' then 'Motorista bloqueado.'
    when v_phone is null then 'Motorista sem WhatsApp ou celular cadastrado.'
    when t.pix_button and v_vals ->> 'pix.copia_cola' = '—' then 'A locadora não tem chave Pix cadastrada (Configurações > Empresa).'
  end;
  insert into public.messages (id, dispatch_id, driver_id, direction, phone, kind, template_id, template_name, language, params, body,
                               status, scheduled_for, failed_at, error, created_by, receivable_id, automation)
  values (v_id, p_dispatch, d.id, 'saida', v_phone, 'modelo', t.id, t.meta_name, t.language, v_params,
          private.message_render(t.body, v_params), case when v_reason is null then 'pendente' else 'falhou' end::public.message_status,
          v_now, case when v_reason is not null then v_now end, v_reason, p_created_by, p_receivable, p_automation);
  if t.pix_button and v_reason is null then
    insert into public.message_pix (message_id, code, amount, label, company, due_date)
    values (v_id, v_vals ->> 'pix.copia_cola', (v_vals ->> '_pix_amount')::numeric, v_vals ->> '_pix_label',
            v_vals ->> '_company', (v_vals ->> '_pix_due')::date);
  end if;
  return v_id;
end;
$$;

-- Execução de um disparo: mesma regra de antes, agora pela função comum (inclui o Pix).
create or replace function private.dispatch_materialize(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  ds public.message_dispatches;
  d public.drivers;
  v_count integer := 0;
  v_now timestamptz := now();
  v_next timestamptz;
begin
  select * into ds from public.message_dispatches where id = p_id for update;
  if not found or ds.status <> 'ativa' or ds.next_run_at is null or ds.next_run_at > v_now then
    return 0;
  end if;

  for d in select * from private.dispatch_recipients(ds.audience, ds.driver_ids) loop
    perform private.message_enqueue(ds.template_id, d.id, ds.fixed_values, null, ds.id, ds.created_by, null);
    v_count := v_count + 1;
  end loop;

  v_next := private.dispatch_next_run(ds.starts_at, ds.recurrence, v_now);
  if v_next is not null and ds.until_date is not null and (v_next at time zone 'America/Sao_Paulo')::date > ds.until_date then
    v_next := null;
  end if;
  update public.message_dispatches
     set runs_count = runs_count + 1, last_run_at = v_now, next_run_at = v_next,
         status = case when v_next is null then 'concluida' else status end
   where id = ds.id;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Cobrança automática de parcela vencida
-- -----------------------------------------------------------------------------
create table public.message_automations (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null default private.insert_tenant_id() references public.tenants (id) on delete cascade,
  kind          text not null check (kind in ('parcela_vencida')),
  template_id   uuid not null references public.message_templates (id) on delete restrict,
  hours_after   integer not null default 10 check (hours_after between 0 and 720),
  active        boolean not null default false,
  activated_at  timestamptz,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint message_automations_kind_key unique (tenant_id, kind),
  constraint message_automations_active_check check (not active or activated_at is not null)
);
comment on table public.message_automations is
  'Mensagens automáticas da locadora. parcela_vencida: hours_after horas depois da meia-noite que encerra o dia do vencimento, '
  'uma mensagem por parcela que continue em aberto (parcelas com vencimento até 7 dias antes da ativação).';
create index message_automations_tenant_idx on public.message_automations (tenant_id);

create trigger message_automations_set_updated_at before update on public.message_automations
  for each row execute function private.set_updated_at();
create trigger message_automations_audit after insert or update or delete on public.message_automations
  for each row execute function private.audit_row_change();

alter table public.message_automations enable row level security;
create policy message_automations_select_staff on public.message_automations for select to authenticated using (private.is_staff());
create policy tenant_isolation on public.message_automations as restrictive for all to authenticated
  using (tenant_id = (select private.current_tenant_id()))
  with check (tenant_id = (select private.current_tenant_id()));
create policy definer_access on public.message_automations for all to rt_definer using (true) with check (true);
create policy definer_tenant on public.message_automations as restrictive for all to rt_definer
  using (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null))
  with check (tenant_id = (select private.current_tenant_id())
         or ((select private.current_tenant_id()) is null and (select auth.uid()) is null));
revoke all on public.message_automations from anon;
revoke insert, update, delete, truncate on public.message_automations from authenticated;
grant select, insert, update, delete on public.message_automations to rt_definer;

-- Liga, desliga ou ajusta a cobrança automática (administrador ou gerente).
create or replace function public.message_automation_save(p_kind text, p_template uuid, p_hours integer, p_active boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.message_templates;
  a public.message_automations;
  v_id uuid;
begin
  if not private.has_role('admin', 'gerente') then
    raise exception 'Somente administrador ou gerente configura a cobrança automática.' using errcode = '42501';
  end if;
  if p_kind is distinct from 'parcela_vencida' then
    raise exception 'Tipo de mensagem automática inválido.' using errcode = '22023';
  end if;
  if p_hours is null or p_hours < 0 or p_hours > 720 then
    raise exception 'Informe de 0 a 720 horas.' using errcode = '22023';
  end if;
  select * into t from public.message_templates where id = p_template;
  if not found then
    raise exception 'Modelo de mensagem não encontrado.' using errcode = 'P0002';
  end if;
  if p_active and not t.active then
    raise exception 'O modelo escolhido está desativado.' using errcode = '22023';
  end if;
  if t.variables ? 'livre' then
    raise exception 'A cobrança automática não pode usar modelo com texto livre: escolha um modelo só com campos do sistema.' using errcode = '22023';
  end if;

  select * into a from public.message_automations where kind = p_kind;
  if found then
    update public.message_automations
       set template_id = t.id, hours_after = p_hours, active = coalesce(p_active, false),
           activated_at = case when p_active and not a.active then now() else a.activated_at end,
           updated_by = auth.uid()
     where id = a.id
    returning id into v_id;
  else
    insert into public.message_automations (kind, template_id, hours_after, active, activated_at)
    values (p_kind, t.id, p_hours, coalesce(p_active, false), case when p_active then now() end)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;
comment on function public.message_automation_save(text, uuid, integer, boolean) is
  'Configura a cobrança automática de parcela vencida (modelo, horas após a meia-noite do vencimento, ligada/desligada).';

-- Gera as cobranças de parcela vencida da locadora em uso (app.tenant_id). Uma por parcela.
create or replace function private.overdue_reminders_run()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.message_automations;
  x record;
  v_count integer := 0;
  v_today date := private.today_br();
begin
  select * into a from public.message_automations where kind = 'parcela_vencida' and active;
  if not found then
    return 0;
  end if;
  for x in
    select rc.id, rc.driver_id
      from public.receivables rc
     where rc.status in ('em_aberto', 'parcialmente_pago')
       and rc.balance_amount > 0
       and rc.due_date < v_today
       and rc.due_date >= (a.activated_at at time zone 'America/Sao_Paulo')::date - 7
       and ((rc.due_date + 1)::timestamp + make_interval(hours => a.hours_after)) at time zone 'America/Sao_Paulo' <= now()
       and not exists (select 1 from public.messages m where m.receivable_id = rc.id and m.automation = 'parcela_vencida')
     order by rc.due_date, rc.id
     limit 200
  loop
    perform private.message_enqueue(a.template_id, x.driver_id, '{}'::jsonb, x.id, null, coalesce(a.updated_by, a.created_by), 'parcela_vencida');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Agendador (a cada minuto): disparos vencidos, cobranças automáticas e chamada ao processador.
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
  if not exists (select 1 from public.messages where status = 'pendente' and scheduled_for <= now()) then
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
-- 7. Fila: devolve o parâmetro do botão do Pix (id da mensagem) quando houver
-- -----------------------------------------------------------------------------
drop function if exists public.messaging_claim(integer, uuid);
create function public.messaging_claim(p_limit integer default 50, p_dispatch uuid default null)
returns table(id uuid, phone text, kind text, template_name text, language text, params jsonb, body text, url_param text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  update public.messages m
     set status = 'falhou', failed_at = now(), error = 'Envio interrompido. Confira no WhatsApp antes de reenviar.'
   where m.status = 'enviando' and m.updated_at < now() - interval '15 minutes';
  update public.messages m
     set status = 'falhou', failed_at = now(), error = 'A janela de 24 horas para texto livre fechou antes do envio.'
   where m.status = 'pendente' and m.kind = 'texto' and m.scheduled_for <= now() and not private.message_window_open(m.driver_id);
  return query
  with c as (
    select m.id from public.messages m
     where m.status = 'pendente' and m.scheduled_for <= now() and (p_dispatch is null or m.dispatch_id = p_dispatch)
       and private.tenant_has_access(m.tenant_id)
     order by m.scheduled_for, m.created_at
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
     for update skip locked
  ), u as (
    update public.messages m
       set status = 'enviando', attempts = m.attempts + 1
      from c where m.id = c.id
    returning m.id, m.phone, m.kind, m.template_name, m.language, m.params, m.body
  )
  select u.id, u.phone, u.kind, u.template_name, u.language, u.params, u.body,
         case when exists (select 1 from public.message_pix p where p.message_id = u.id) then u.id::text end
    from u;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Reenvio: modelo com Pix é montado de novo (valores e código atuais, com o
--    botão); a cobrança de uma parcela já quitada não é reenviada.
-- -----------------------------------------------------------------------------
create or replace function public.message_retry(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.messages;
  d public.drivers;
  t public.message_templates;
  v_fixed jsonb := '{}';
  v_status public.message_status;
  v_error text;
  v_id uuid;
  i integer;
begin
  if not private.is_staff() then
    raise exception 'Sem permissão para enviar mensagens.' using errcode = '42501';
  end if;
  select * into m from public.messages where id = p_id;
  if not found or m.direction <> 'saida' or m.status <> 'falhou' then
    raise exception 'Só mensagens que falharam podem ser reenviadas.' using errcode = 'P0001';
  end if;
  select * into d from public.drivers where id = m.driver_id and deleted_at is null;
  if not found or d.whatsapp_opt_out_at is not null or private.driver_whatsapp(d) is null then
    raise exception 'O motorista não pode receber mensagens (sem número ou pediu para não receber).' using errcode = 'P0001';
  end if;
  if m.kind = 'texto' and not private.message_window_open(d.id) then
    raise exception 'A janela de 24 horas para texto livre está fechada. Use um modelo aprovado.' using errcode = 'P0001';
  end if;
  if m.receivable_id is not null and not exists (
    select 1 from public.receivables rc
     where rc.id = m.receivable_id and rc.status in ('em_aberto', 'parcialmente_pago') and rc.balance_amount > 0
  ) then
    raise exception 'A parcela desta cobrança não está mais em aberto.' using errcode = 'P0001';
  end if;

  select * into t from public.message_templates where id = m.template_id;
  if m.kind = 'modelo' and t.pix_button then
    -- Textos livres do envio original continuam; o resto (valores e Pix) é recalculado.
    for i in 1..jsonb_array_length(t.variables) loop
      if t.variables ->> (i - 1) = 'livre' then
        v_fixed := v_fixed || jsonb_build_object(i::text, m.params ->> (i - 1));
      end if;
    end loop;
    v_id := private.message_enqueue(t.id, d.id, v_fixed, m.receivable_id, m.dispatch_id, auth.uid(), null);
    select status, error into v_status, v_error from public.messages where id = v_id;
    if v_status = 'falhou' then
      raise exception '%', v_error using errcode = 'P0001';
    end if;
    return v_id;
  end if;

  insert into public.messages (dispatch_id, driver_id, direction, phone, kind, template_id, template_name, language, params, body, status,
                               scheduled_for, receivable_id)
  values (m.dispatch_id, d.id, 'saida', private.driver_whatsapp(d), m.kind, m.template_id, m.template_name, m.language, m.params, m.body,
          'pendente', now(), m.receivable_id)
  returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------
revoke all on function
  private.pix_ascii(text, integer), private.pix_field(text, text), private.pix_crc16(text),
  private.pix_key_normalized(text, text), private.pix_brcode(text, text, text, text, numeric, text),
  private.company_pix(numeric, text), private.receivable_late_calc(uuid, date),
  private.message_values(uuid, uuid),
  private.message_enqueue(uuid, uuid, jsonb, uuid, uuid, uuid, text), private.overdue_reminders_run()
from public;
grant execute on function
  private.pix_ascii(text, integer), private.pix_field(text, text), private.pix_crc16(text),
  private.pix_key_normalized(text, text), private.pix_brcode(text, text, text, text, numeric, text)
to authenticated, service_role, rt_definer;

revoke all on function public.messaging_claim(integer, uuid) from public, anon, authenticated;
grant execute on function public.messaging_claim(integer, uuid) to service_role;

revoke all on function public.message_automation_save(text, uuid, integer, boolean) from public, anon;
grant execute on function public.message_automation_save(text, uuid, integer, boolean) to authenticated;

revoke all on function public.pix_link(uuid) from public;
grant execute on function public.pix_link(uuid) to anon, authenticated, service_role;

select private.assign_definer_owner();
