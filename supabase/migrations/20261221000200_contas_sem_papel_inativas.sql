-- =============================================================================
-- Defesa em profundidade contra autocadastro.
-- O cadastro público deve estar desligado no Auth, mas, se for religado por engano
-- (o padrão de projetos novos no Supabase é "ligado"), a conta criada sem papel
-- definido pelo servidor (app_metadata.role, só gravável pela service role) nasce
-- INATIVA e não enxerga dado algum. Usuários criados pela tela de usuários ou
-- pelos scripts recebem o papel e ficam ativos.
-- =============================================================================

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_role boolean := new.raw_app_meta_data ->> 'role' in ('admin', 'gerente', 'operador');
  v_role public.app_role := 'operador';
  v_name text;
begin
  if v_has_role then
    v_role := (new.raw_app_meta_data ->> 'role')::public.app_role;
  end if;

  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if v_name is null or char_length(v_name) < 2 then
    v_name := split_part(new.email, '@', 1);
  end if;

  insert into public.profiles (id, full_name, email, role, active)
  values (new.id, left(v_name, 120), new.email, v_role, coalesce(v_has_role, false));

  return new;
end;
$$;

-- O GoTrue grava o app_metadata num UPDATE logo após o INSERT. Na PRIMEIRA
-- atribuição de papel pela service role, a conta é ativada; trocas posteriores
-- não reativam quem foi desativado por um administrador.
create or replace function private.sync_user_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.raw_app_meta_data ->> 'role' in ('admin', 'gerente', 'operador') then
    update public.profiles
       set role = (new.raw_app_meta_data ->> 'role')::public.app_role,
           active = case when old.raw_app_meta_data ->> 'role' is null then true else active end
     where id = new.id;
  end if;
  return new;
end;
$$;
