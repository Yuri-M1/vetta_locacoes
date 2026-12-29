-- Botão "Gerar Pix do Asaas" na parcela (Financeiro > Parcela).
-- O valor e o vencimento da cobrança vêm daqui (regra oficial no banco, igual à da cobrança de
-- parcela vencida): saldo + multa e juros calculados para hoje, vencendo no vencimento da parcela
-- ou hoje, se já venceu. A criação no Asaas é feita pelo servidor com a chave da locadora (Vault).

create or replace function public.receivable_asaas_quote(p_receivable uuid)
returns table (tenant_id uuid, amount numeric, charge_due date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rc record;
  v_late jsonb;
  v_today date := private.today_br();
begin
  perform private.require_finance();
  if not private.asaas_active() then
    raise exception 'Conecte o Asaas em Configurações > Recebimentos pelo Asaas.' using errcode = 'P0001';
  end if;
  select x.id, x.tenant_id, x.status, x.due_date, x.balance_amount into rc
    from public.receivables x
   where x.id = p_receivable and x.tenant_id = private.current_tenant_id();
  if rc.id is null then
    raise exception 'Parcela não encontrada.' using errcode = 'P0002';
  end if;
  if rc.status not in ('em_aberto', 'parcialmente_pago') then
    raise exception 'A parcela não está em aberto.' using errcode = 'P0001';
  end if;
  v_late := private.receivable_late_calc(rc.id, v_today);
  amount := round(rc.balance_amount + coalesce((v_late ->> 'fine')::numeric, 0) + coalesce((v_late ->> 'interest')::numeric, 0), 2);
  if amount <= 0 then
    raise exception 'A parcela não tem saldo a cobrar.' using errcode = 'P0001';
  end if;
  tenant_id := rc.tenant_id;
  charge_due := greatest(rc.due_date, v_today);
  return next;
end;
$$;

revoke all on function public.receivable_asaas_quote(uuid) from public, anon;
grant execute on function public.receivable_asaas_quote(uuid) to authenticated;

select private.assign_definer_owner();
