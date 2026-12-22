-- =============================================================================
-- Mensageria (22/12/2026): mensagens de WhatsApp para motoristas.
-- - Modelos aprovados na Meta (message_templates): a conversa iniciada pela empresa só é entregue
--   por modelo aprovado; texto livre só nas 24 h seguintes a uma mensagem do motorista.
-- - Disparos (message_dispatches): agora, em data e hora marcadas ou recorrentes (diário, semanal,
--   mensal) para um motorista, vários ou grupos (ativos, com locação ativa, com parcela vencida).
-- - Mensagens (messages): uma linha por destinatário e envio, com a situação devolvida pela Meta
--   (enviada, entregue, lida, falhou) e as respostas recebidas pelo webhook.
-- A fila é processada pelo servidor da aplicação (rota /integracoes/mensagens/processar), chamada
-- pelo pg_cron a cada minuto via pg_net. O token do WhatsApp nunca fica no banco.
-- =============================================================================

create type public.message_direction as enum ('saida', 'entrada');
create type public.message_status as enum ('pendente', 'enviando', 'enviada', 'entregue', 'lida', 'falhou', 'cancelada', 'recebida');
create type public.message_audience as enum ('motoristas', 'ativos', 'locacao_ativa', 'parcela_vencida');
create type public.message_recurrence as enum ('unica', 'diaria', 'semanal', 'mensal');
create type public.message_dispatch_status as enum ('ativa', 'pausada', 'concluida', 'cancelada');

-- Opt-out: motorista que respondeu SAIR/PARAR (ou marcado pela equipe) não recebe disparos.
alter table public.drivers add column whatsapp_opt_out_at timestamptz;
comment on column public.drivers.whatsapp_opt_out_at is
  'Quando o motorista pediu para não receber mensagens (resposta SAIR/PARAR ou registro da equipe). Nulo = recebe.';

-- -----------------------------------------------------------------------------
-- Campos que os modelos podem usar ({{1}}, {{2}}... → fonte do valor)
-- -----------------------------------------------------------------------------
create or replace function private.message_variable_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['livre', 'motorista.nome', 'motorista.primeiro_nome', 'empresa.nome', 'locacao.numero', 'veiculo.placa',
               'parcela.proximo_vencimento', 'parcela.proximo_valor', 'divida.total_vencido', 'divida.parcelas_vencidas'];
$$;

-- -----------------------------------------------------------------------------
-- Modelos de mensagem (cópia local dos modelos aprovados no WhatsApp Manager)
-- -----------------------------------------------------------------------------
create table public.message_templates (
  id          uuid primary key default gen_random_uuid(),
  label       text not null check (char_length(btrim(label)) between 3 and 80),
  meta_name   text not null check (meta_name ~ '^[a-z0-9_]+$' and char_length(meta_name) <= 512),
  language    text not null default 'pt_BR' check (language ~ '^[a-z]{2}(_[A-Z]{2})?$'),
  category    text not null default 'utilidade' check (category in ('utilidade', 'marketing')),
  body        text not null check (char_length(btrim(body)) between 1 and 1024),
  variables   jsonb not null default '[]',
  active      boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (meta_name, language)
);
comment on table public.message_templates is
  'Modelos de mensagem aprovados na Meta. body = texto do modelo com {{1}}, {{2}}...; variables[n-1] = fonte do valor de {{n}}.';

create or replace function private.guard_message_template()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
  v_max integer;
begin
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_by := coalesce((select auth.uid()), old.updated_by);
  end if;
  if jsonb_typeof(new.variables) <> 'array'
     or exists (select 1 from jsonb_array_elements(new.variables) v
                 where jsonb_typeof(v) <> 'string' or not (v #>> '{}' = any (private.message_variable_keys()))) then
    raise exception 'Campo de modelo inválido. Use apenas os campos da lista.' using errcode = '23514';
  end if;
  select count(distinct m[1]), coalesce(max(m[1]::integer), 0) into v_count, v_max
    from regexp_matches(new.body, '\{\{\s*([0-9]+)\s*\}\}', 'g') m;
  if v_count <> v_max then
    raise exception 'As variáveis do modelo precisam ser numeradas em sequência: {{1}}, {{2}}...' using errcode = '23514';
  end if;
  if jsonb_array_length(new.variables) <> v_count then
    raise exception 'Informe a origem de cada variável do modelo ({{1}} a {{%}}).', v_count using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger message_templates_guard before insert or update on public.message_templates
  for each row execute function private.guard_message_template();
create trigger message_templates_set_updated_at before update on public.message_templates
  for each row execute function private.set_updated_at();
create trigger message_templates_audit after insert or update or delete on public.message_templates
  for each row execute function private.audit_row_change();

alter table public.message_templates enable row level security;
create policy message_templates_select_staff on public.message_templates for select to authenticated using (private.is_staff());
create policy message_templates_insert_admin on public.message_templates for insert to authenticated with check (private.has_role('admin'));
create policy message_templates_update_admin on public.message_templates for update to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));
create policy message_templates_delete_admin on public.message_templates for delete to authenticated using (private.has_role('admin'));
revoke all on public.message_templates from anon;
revoke truncate on public.message_templates from authenticated;

-- -----------------------------------------------------------------------------
-- Disparos (agora, agendados ou recorrentes)
-- -----------------------------------------------------------------------------
create table public.message_dispatches (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (char_length(btrim(title)) between 3 and 120),
  template_id   uuid not null references public.message_templates (id) on delete restrict,
  fixed_values  jsonb not null default '{}',
  audience      public.message_audience not null,
  driver_ids    uuid[] not null default '{}',
  recurrence    public.message_recurrence not null default 'unica',
  starts_at     timestamptz not null,
  until_date    date,
  next_run_at   timestamptz,
  last_run_at   timestamptz,
  runs_count    integer not null default 0,
  status        public.message_dispatch_status not null default 'ativa',
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint message_dispatches_drivers_check check (
    (audience = 'motoristas' and cardinality(driver_ids) between 1 and 500) or (audience <> 'motoristas' and cardinality(driver_ids) = 0)),
  constraint message_dispatches_until_check check (until_date is null or recurrence <> 'unica')
);
comment on table public.message_dispatches is
  'Disparo de um modelo para um público, uma vez ou recorrente. Cada execução gera uma mensagem por destinatário.';
create index message_dispatches_due_idx on public.message_dispatches (next_run_at) where status = 'ativa';

create trigger message_dispatches_set_updated_at before update on public.message_dispatches
  for each row execute function private.set_updated_at();
create trigger message_dispatches_audit after insert or update on public.message_dispatches
  for each row execute function private.audit_row_change();

alter table public.message_dispatches enable row level security;
create policy message_dispatches_select_staff on public.message_dispatches for select to authenticated using (private.is_staff());
revoke all on public.message_dispatches from anon;
revoke insert, update, delete, truncate on public.message_dispatches from authenticated;

-- -----------------------------------------------------------------------------
-- Mensagens (saída e entrada)
-- -----------------------------------------------------------------------------
create table public.messages (
  id                  uuid primary key default gen_random_uuid(),
  dispatch_id         uuid references public.message_dispatches (id) on delete restrict,
  driver_id           uuid references public.drivers (id) on delete restrict,
  direction           public.message_direction not null,
  phone               text check (phone is null or phone ~ '^\+[0-9]{8,15}$'),
  kind                text not null check (kind in ('modelo', 'texto')),
  template_id         uuid references public.message_templates (id) on delete set null,
  template_name       text check (template_name is null or char_length(template_name) <= 512),
  language            text check (language is null or char_length(language) <= 10),
  params              jsonb not null default '[]',
  body                text not null check (char_length(body) between 1 and 4096),
  status              public.message_status not null,
  scheduled_for       timestamptz,
  attempts            integer not null default 0,
  sent_at             timestamptz,
  delivered_at        timestamptz,
  read_at             timestamptz,
  failed_at           timestamptz,
  received_at         timestamptz,
  error               text check (error is null or char_length(error) <= 1000),
  provider_message_id text unique check (provider_message_id is null or char_length(provider_message_id) <= 200),
  created_by          uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint messages_direction_check check (
    (direction = 'entrada' and status = 'recebida' and kind = 'texto')
    or (direction = 'saida' and status <> 'recebida'))
);
comment on table public.messages is
  'Mensagens de WhatsApp com motoristas: saída (modelo ou texto livre) e entrada (respostas recebidas pelo webhook).';
create index messages_driver_idx on public.messages (driver_id, created_at desc);
create index messages_queue_idx on public.messages (scheduled_for) where status = 'pendente';
create index messages_dispatch_idx on public.messages (dispatch_id, created_at desc);
create index messages_created_idx on public.messages (created_at desc);

create trigger messages_set_updated_at before update on public.messages
  for each row execute function private.set_updated_at();

alter table public.messages enable row level security;
create policy messages_select_staff on public.messages for select to authenticated using (private.is_staff());
revoke all on public.messages from anon;
revoke insert, update, delete, truncate on public.messages from authenticated;

-- -----------------------------------------------------------------------------
-- Auxiliares
-- -----------------------------------------------------------------------------

-- Variantes de um número brasileiro (com e sem o 9º dígito), só dígitos.
create or replace function private.br_phone_variants(p_phone text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  with d as (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as n)
  select array_remove(array[
    n,
    case when n ~ '^55[1-9][0-9][6-9][0-9]{7}$' then substr(n, 1, 4) || '9' || substr(n, 5) end,
    case when n ~ '^55[1-9][0-9]9[0-9]{8}$' then substr(n, 1, 4) || substr(n, 6) end
  ], null)
  from d;
$$;

-- Número de WhatsApp do motorista (E.164): whatsapp ou, sem ele, o celular.
create or replace function private.driver_whatsapp(d public.drivers)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(d.whatsapp, d.mobile_phone);
$$;

-- Valores dos campos de mensagem para um motorista (sem valor = "—": a Meta recusa parâmetro vazio).
create or replace function private.message_values(p_driver uuid)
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
  v_company text;
  v_today date := private.today_br();
begin
  select * into d from public.drivers where id = p_driver;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) into v_company from public.company_settings where id = 1;
  select rt.number, v.plate into r
    from public.rentals rt join public.vehicles v on v.id = rt.vehicle_id
   where rt.driver_id = p_driver and rt.status not in ('encerrada', 'cancelada')
   order by (rt.status = 'ativa') desc, rt.start_date desc limit 1;
  select rc.due_date, rc.balance_amount into n
    from public.receivables rc
   where rc.driver_id = p_driver and rc.status in ('em_aberto', 'parcialmente_pago') and rc.due_date >= v_today
   order by rc.due_date limit 1;
  select count(*)::integer as qty, coalesce(sum(rc.balance_amount), 0) as total into o
    from public.receivables rc
   where rc.driver_id = p_driver and rc.status in ('em_aberto', 'parcialmente_pago') and rc.due_date < v_today;
  return jsonb_build_object(
    'motorista.nome', coalesce(d.full_name, '—'),
    'motorista.primeiro_nome', coalesce(split_part(btrim(d.full_name), ' ', 1), '—'),
    'empresa.nome', coalesce(v_company, '—'),
    'locacao.numero', case when r.number is null then '—' else 'LOC-' || lpad(r.number::text, 6, '0') end,
    'veiculo.placa', coalesce(r.plate, '—'),
    'parcela.proximo_vencimento', coalesce(to_char(n.due_date, 'DD/MM/YYYY'), '—'),
    'parcela.proximo_valor', case when n.balance_amount is null then '—' else 'R$ ' || private.fmt_money(n.balance_amount) end,
    'divida.total_vencido', 'R$ ' || private.fmt_money(o.total),
    'divida.parcelas_vencidas', o.qty::text
  );
end;
$$;

-- Texto do modelo com os valores: {{1}} → params[0]...
create or replace function private.message_render(p_body text, p_params jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_out text := p_body;
  i integer;
begin
  for i in reverse jsonb_array_length(p_params)..1 loop
    v_out := regexp_replace(v_out, '\{\{\s*' || i || '\s*\}\}', replace(p_params ->> (i - 1), '\', '\\'), 'g');
  end loop;
  return left(v_out, 4096);
end;
$$;

-- Próxima execução de um disparo recorrente depois de p_after (no horário de Brasília, a partir do início).
create or replace function private.dispatch_next_run(p_starts timestamptz, p_recurrence public.message_recurrence, p_after timestamptz)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v_local timestamp := p_starts at time zone 'America/Sao_Paulo';
  v_step interval;
  v_n integer;
  v_next timestamptz;
begin
  if p_recurrence = 'unica' then
    return case when p_starts > p_after then p_starts end;
  end if;
  if p_starts > p_after then
    return p_starts;
  end if;
  v_step := case p_recurrence when 'diaria' then interval '1 day' when 'semanal' then interval '7 days' else interval '1 month' end;
  -- Estimativa do número de passos e ajuste fino (meses têm tamanhos diferentes).
  v_n := greatest(1, floor(extract(epoch from (p_after - p_starts)) / extract(epoch from
           case p_recurrence when 'mensal' then interval '31 days' else v_step end))::integer);
  loop
    -- Sempre a partir do início: o dia 31 não "escorrega" para o dia 28/30 nos meses seguintes.
    v_next := (v_local + v_step * v_n) at time zone 'America/Sao_Paulo';
    exit when v_next > p_after;
    v_n := v_n + 1;
  end loop;
  return v_next;
end;
$$;

-- Motoristas do público de um disparo.
create or replace function private.dispatch_recipients(p_audience public.message_audience, p_driver_ids uuid[])
returns setof public.drivers
language sql
stable
security definer
set search_path = ''
as $$
  select d.* from public.drivers d
   where d.deleted_at is null
     and case p_audience
           when 'motoristas' then d.id = any (p_driver_ids)
           when 'ativos' then d.status = 'ativo'
           when 'locacao_ativa' then exists (select 1 from public.rentals r where r.driver_id = d.id and r.status in ('ativa', 'suspensa'))
           when 'parcela_vencida' then exists (
             select 1 from public.receivables rc
              where rc.driver_id = d.id and rc.status in ('em_aberto', 'parcialmente_pago') and rc.due_date < private.today_br())
         end
   order by d.full_name;
$$;

-- Gera as mensagens de uma execução do disparo e agenda a próxima. Destinatário sem WhatsApp,
-- bloqueado ou que pediu para não receber fica registrado como "falhou", com o motivo.
create or replace function private.dispatch_materialize(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  ds public.message_dispatches;
  t public.message_templates;
  d public.drivers;
  v_vals jsonb;
  v_params jsonb;
  v_phone text;
  v_reason text;
  v_count integer := 0;
  v_now timestamptz := now();
  v_next timestamptz;
  i integer;
begin
  select * into ds from public.message_dispatches where id = p_id for update;
  if not found or ds.status <> 'ativa' or ds.next_run_at is null or ds.next_run_at > v_now then
    return 0;
  end if;
  select * into t from public.message_templates where id = ds.template_id;

  for d in select * from private.dispatch_recipients(ds.audience, ds.driver_ids) loop
    v_vals := private.message_values(d.id);
    v_params := '[]';
    for i in 1..jsonb_array_length(t.variables) loop
      v_params := v_params || to_jsonb(coalesce(nullif(btrim(
        case when t.variables ->> (i - 1) = 'livre' then ds.fixed_values ->> i::text else v_vals ->> (t.variables ->> (i - 1)) end
      ), ''), '—'));
    end loop;
    v_phone := private.driver_whatsapp(d);
    v_reason := case
      when not t.active then 'O modelo de mensagem foi desativado.'
      when d.whatsapp_opt_out_at is not null then 'O motorista pediu para não receber mensagens.'
      when d.status = 'bloqueado' then 'Motorista bloqueado.'
      when v_phone is null then 'Motorista sem WhatsApp ou celular cadastrado.'
    end;
    insert into public.messages (dispatch_id, driver_id, direction, phone, kind, template_id, template_name, language, params, body,
                                 status, scheduled_for, failed_at, error, created_by)
    values (ds.id, d.id, 'saida', v_phone, 'modelo', t.id, t.meta_name, t.language, v_params,
            private.message_render(t.body, v_params), case when v_reason is null then 'pendente' else 'falhou' end::public.message_status,
            v_now, case when v_reason is not null then v_now end, v_reason, ds.created_by);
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
-- Ações da equipe
-- -----------------------------------------------------------------------------

-- Novo disparo. Grupos e mais de um motorista: administrador ou gerente.
create or replace function public.message_dispatch_create(
  p_title text, p_template uuid, p_values jsonb, p_audience public.message_audience, p_drivers uuid[],
  p_recurrence public.message_recurrence, p_starts_at timestamptz, p_until date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.message_templates;
  v_id uuid;
  v_drivers uuid[] := coalesce((select array_agg(distinct x) from unnest(p_drivers) x where x is not null), '{}');
  i integer;
begin
  if not private.is_staff() then
    raise exception 'Sem permissão para enviar mensagens.' using errcode = '42501';
  end if;
  if (p_audience <> 'motoristas' or cardinality(v_drivers) > 1) and not private.has_role('admin', 'gerente') then
    raise exception 'Envio para grupos ou para vários motoristas: somente administrador ou gerente.' using errcode = '42501';
  end if;
  select * into t from public.message_templates where id = p_template;
  if not found or not t.active then
    raise exception 'Modelo de mensagem não encontrado ou desativado.' using errcode = 'P0002';
  end if;
  for i in 1..jsonb_array_length(t.variables) loop
    if t.variables ->> (i - 1) = 'livre' and coalesce(btrim(p_values ->> i::text), '') = '' then
      raise exception 'Preencha o texto da variável {{%}} do modelo.', i using errcode = '22023';
    end if;
  end loop;
  if p_starts_at is null or p_starts_at < now() - interval '5 minutes' then
    raise exception 'A data e a hora do envio não podem estar no passado.' using errcode = '22023';
  end if;
  if p_until is not null and p_until < (p_starts_at at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data final da repetição deve ser depois do primeiro envio.' using errcode = '22023';
  end if;
  if p_audience = 'motoristas' and cardinality(v_drivers) = 0 then
    raise exception 'Escolha ao menos um motorista.' using errcode = '22023';
  end if;

  insert into public.message_dispatches (title, template_id, fixed_values, audience, driver_ids, recurrence, starts_at, until_date, next_run_at)
  values (btrim(p_title), t.id, coalesce(p_values, '{}'), p_audience, case when p_audience = 'motoristas' then v_drivers else '{}' end,
          p_recurrence, greatest(p_starts_at, now()), case when p_recurrence = 'unica' then null else p_until end, greatest(p_starts_at, now()))
  returning id into v_id;
  -- Envio imediato: as mensagens já entram na fila.
  perform private.dispatch_materialize(v_id);
  return v_id;
end;
$$;

-- Pausar, retomar ou cancelar um disparo (quem criou, administrador ou gerente).
create or replace function public.message_dispatch_set_status(p_id uuid, p_status public.message_dispatch_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ds public.message_dispatches;
begin
  select * into ds from public.message_dispatches where id = p_id for update;
  if not found then
    raise exception 'Disparo não encontrado.' using errcode = 'P0002';
  end if;
  if not (private.has_role('admin', 'gerente') or (private.is_staff() and ds.created_by = (select auth.uid()))) then
    raise exception 'Sem permissão para alterar este disparo.' using errcode = '42501';
  end if;
  if ds.status in ('concluida', 'cancelada') then
    raise exception 'Disparo já concluído ou cancelado.' using errcode = 'P0001';
  end if;
  if p_status not in ('ativa', 'pausada', 'cancelada') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  update public.message_dispatches
     set status = p_status, updated_by = (select auth.uid()),
         -- Ao retomar, a próxima execução é a primeira depois de agora (as perdidas na pausa não são enviadas).
         next_run_at = case when p_status = 'ativa' then private.dispatch_next_run(starts_at, recurrence, now() - interval '1 minute')
                            when p_status = 'cancelada' then null else next_run_at end
   where id = ds.id;
  if p_status = 'ativa' and (select next_run_at from public.message_dispatches where id = ds.id) is null then
    update public.message_dispatches set status = 'concluida' where id = ds.id;
  end if;
  if p_status = 'cancelada' then
    update public.messages set status = 'cancelada', error = 'Disparo cancelado.' where dispatch_id = ds.id and status = 'pendente';
  end if;
end;
$$;

-- Texto livre para um motorista: só dentro das 24 h após a última mensagem dele (regra da Meta).
create or replace function public.message_send_text(p_driver uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.drivers;
  v_id uuid;
begin
  if not private.is_staff() then
    raise exception 'Sem permissão para enviar mensagens.' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 4096 then
    raise exception 'Escreva a mensagem (até 4.096 caracteres).' using errcode = '22023';
  end if;
  select * into d from public.drivers where id = p_driver and deleted_at is null;
  if not found then
    raise exception 'Motorista não encontrado.' using errcode = 'P0002';
  end if;
  if d.whatsapp_opt_out_at is not null then
    raise exception 'O motorista pediu para não receber mensagens.' using errcode = 'P0001';
  end if;
  if not private.message_window_open(p_driver) then
    raise exception 'Texto livre só pode ser enviado até 24 horas depois da última mensagem do motorista. Use um modelo aprovado.'
      using errcode = 'P0001';
  end if;
  insert into public.messages (driver_id, direction, phone, kind, body, status, scheduled_for)
  values (d.id, 'saida', private.driver_whatsapp(d), 'texto', btrim(p_body), 'pendente', now())
  returning id into v_id;
  return v_id;
end;
$$;

-- Janela de 24 h aberta (o motorista escreveu nas últimas 24 horas).
create or replace function private.message_window_open(p_driver uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.messages
                  where driver_id = p_driver and direction = 'entrada' and received_at > now() - interval '24 hours');
$$;

create or replace function public.message_window_open(p_driver uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_staff() and private.message_window_open(p_driver);
$$;

-- Reenviar uma mensagem que falhou (cria uma nova, preservando o histórico).
create or replace function public.message_retry(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.messages;
  d public.drivers;
  v_id uuid;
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
  insert into public.messages (dispatch_id, driver_id, direction, phone, kind, template_id, template_name, language, params, body, status, scheduled_for)
  values (m.dispatch_id, d.id, 'saida', private.driver_whatsapp(d), m.kind, m.template_id, m.template_name, m.language, m.params, m.body,
          'pendente', now())
  returning id into v_id;
  return v_id;
end;
$$;

-- Equipe registra (ou desfaz) o pedido do motorista para não receber mensagens.
create or replace function public.driver_set_whatsapp_opt_out(p_driver uuid, p_opt_out boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_staff() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update public.drivers set whatsapp_opt_out_at = case when p_opt_out then coalesce(whatsapp_opt_out_at, now()) end
   where id = p_driver and deleted_at is null;
  if not found then
    raise exception 'Motorista não encontrado.' using errcode = 'P0002';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Fila (somente o servidor da aplicação, com a chave de serviço)
-- -----------------------------------------------------------------------------

-- Reserva mensagens pendentes vencidas para envio. Texto livre com a janela fechada falha aqui.
create or replace function public.messaging_claim(p_limit integer default 50, p_dispatch uuid default null)
returns table (id uuid, phone text, kind text, template_name text, language text, params jsonb, body text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  -- Envio interrompido (servidor caiu no meio): não reenvia sozinho para não duplicar.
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
     order by m.scheduled_for, m.created_at
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
     for update skip locked
  )
  update public.messages m
     set status = 'enviando', attempts = m.attempts + 1
    from c where m.id = c.id
  returning m.id, m.phone, m.kind, m.template_name, m.language, m.params, m.body;
end;
$$;

-- Resultado do envio: id da Meta ou erro.
create or replace function public.messaging_result(p_id uuid, p_provider_id text, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages
     set status = case when p_provider_id is not null then 'enviada' else 'falhou' end::public.message_status,
         sent_at = case when p_provider_id is not null then now() end,
         failed_at = case when p_provider_id is null then now() end,
         provider_message_id = p_provider_id,
         error = case when p_provider_id is null then left(coalesce(p_error, 'Falha no envio.'), 1000) end
   where id = p_id and status = 'enviando';
end;
$$;

-- Situação informada pelo webhook (sent/delivered/read/failed). Nunca regride (lida não volta a entregue).
create or replace function public.messaging_webhook_status(p_provider_id text, p_status text, p_at timestamptz, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_at timestamptz := coalesce(p_at, now());
begin
  if p_status = 'failed' then
    update public.messages
       set status = 'falhou', failed_at = v_at, error = left(coalesce(p_error, 'O WhatsApp não entregou a mensagem.'), 1000)
     where provider_message_id = p_provider_id and status in ('enviando', 'enviada');
  elsif p_status = 'delivered' then
    update public.messages
       set status = case when status = 'lida' then status else 'entregue' end, delivered_at = coalesce(delivered_at, v_at)
     where provider_message_id = p_provider_id and status in ('enviando', 'enviada', 'entregue', 'lida');
  elsif p_status = 'read' then
    update public.messages
       set status = 'lida', read_at = coalesce(read_at, v_at), delivered_at = coalesce(delivered_at, v_at)
     where provider_message_id = p_provider_id and status in ('enviando', 'enviada', 'entregue', 'lida');
  elsif p_status = 'sent' then
    update public.messages set sent_at = coalesce(sent_at, v_at)
     where provider_message_id = p_provider_id;
  end if;
end;
$$;

-- Mensagem recebida do motorista. SAIR/PARAR registra o pedido para não receber disparos.
create or replace function public.messaging_webhook_inbound(p_from text, p_provider_id text, p_body text, p_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver uuid;
  v_id uuid;
  v_variants text[] := private.br_phone_variants(p_from);
  v_word text := lower(btrim(coalesce(p_body, '')));
begin
  select d.id into v_driver from public.drivers d
   where d.deleted_at is null
     and (regexp_replace(coalesce(d.whatsapp, ''), '\D', '', 'g') = any (v_variants)
          or regexp_replace(d.mobile_phone, '\D', '', 'g') = any (v_variants))
   order by (d.status = 'ativo') desc, d.created_at desc limit 1;
  insert into public.messages (driver_id, direction, phone, kind, body, status, received_at, provider_message_id, created_by)
  values (v_driver, 'entrada', '+' || regexp_replace(p_from, '\D', '', 'g'), 'texto', left(coalesce(nullif(btrim(p_body), ''), '[mensagem sem texto]'), 4096),
          'recebida', coalesce(p_at, now()), p_provider_id, null)
  on conflict (provider_message_id) do nothing
  returning id into v_id;
  if v_id is not null and v_driver is not null and v_word in ('sair', 'parar', 'pare', 'stop', 'cancelar') then
    update public.drivers set whatsapp_opt_out_at = coalesce(whatsapp_opt_out_at, now()) where id = v_driver;
  end if;
  return v_id;
end;
$$;

-- Endereço e segredo do processador da fila, guardados no Vault (configurados pelo servidor).
create or replace function public.messaging_set_dispatcher(p_url text, p_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_url !~ '^https?://' or char_length(coalesce(p_secret, '')) < 32 then
    raise exception 'Endereço ou segredo do processador inválido.' using errcode = '22023';
  end if;
  select id into v_id from vault.secrets where name = 'vetta_messaging_url';
  if v_id is null then perform vault.create_secret(p_url, 'vetta_messaging_url'); else perform vault.update_secret(v_id, p_url); end if;
  select id into v_id from vault.secrets where name = 'vetta_messaging_secret';
  if v_id is null then perform vault.create_secret(p_secret, 'vetta_messaging_secret'); else perform vault.update_secret(v_id, p_secret); end if;
end;
$$;

-- Execução do pg_cron (a cada minuto): gera as mensagens dos disparos vencidos e chama o processador.
create or replace function private.messaging_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_url text;
  v_secret text;
begin
  for v_id in select id from public.message_dispatches where status = 'ativa' and next_run_at <= now() order by next_run_at limit 50 loop
    perform private.dispatch_materialize(v_id);
  end loop;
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
-- Permissões das funções
-- -----------------------------------------------------------------------------
revoke all on function
  private.message_variable_keys(), private.br_phone_variants(text), private.driver_whatsapp(public.drivers),
  private.message_values(uuid), private.message_render(text, jsonb), private.dispatch_next_run(timestamptz, public.message_recurrence, timestamptz),
  private.dispatch_recipients(public.message_audience, uuid[]), private.dispatch_materialize(uuid), private.message_window_open(uuid),
  private.messaging_tick()
from public;
grant execute on function private.message_variable_keys() to authenticated, service_role;

revoke all on function
  public.message_dispatch_create(text, uuid, jsonb, public.message_audience, uuid[], public.message_recurrence, timestamptz, date),
  public.message_dispatch_set_status(uuid, public.message_dispatch_status),
  public.message_send_text(uuid, text),
  public.message_window_open(uuid),
  public.message_retry(uuid),
  public.driver_set_whatsapp_opt_out(uuid, boolean),
  public.messaging_claim(integer, uuid),
  public.messaging_result(uuid, text, text),
  public.messaging_webhook_status(text, text, timestamptz, text),
  public.messaging_webhook_inbound(text, text, text, timestamptz),
  public.messaging_set_dispatcher(text, text)
from public, anon, authenticated;

grant execute on function
  public.message_dispatch_create(text, uuid, jsonb, public.message_audience, uuid[], public.message_recurrence, timestamptz, date),
  public.message_dispatch_set_status(uuid, public.message_dispatch_status),
  public.message_send_text(uuid, text),
  public.message_window_open(uuid),
  public.message_retry(uuid),
  public.driver_set_whatsapp_opt_out(uuid, boolean)
to authenticated;

grant execute on function
  public.messaging_claim(integer, uuid),
  public.messaging_result(uuid, text, text),
  public.messaging_webhook_status(text, text, timestamptz, text),
  public.messaging_webhook_inbound(text, text, text, timestamptz),
  public.messaging_set_dispatcher(text, text)
to service_role;

-- -----------------------------------------------------------------------------
-- pg_cron + pg_net: a cada minuto
-- -----------------------------------------------------------------------------
do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net indisponível (%); a fila só é processada pelos envios feitos na tela.', sqlerrm;
end;
$$;

do $$
begin
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('vetta-mensagens', '* * * * *', 'select private.messaging_tick()');
exception when others then
  raise notice 'pg_cron indisponível (%); disparos agendados não serão gerados automaticamente.', sqlerrm;
end;
$$;
