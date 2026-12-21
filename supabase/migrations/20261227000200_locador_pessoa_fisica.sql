-- =============================================================================
-- Ajustes pós-implantação (parte 2): locador pessoa física ou jurídica.
-- O sistema também é usado por proprietários pessoa física. Configurações >
-- Empresa passa a aceitar CPF (com os dados de qualificação usados no
-- contrato) além de CNPJ.
-- =============================================================================

alter table public.company_settings
  add column person_type    text not null default 'pj' check (person_type in ('pj', 'pf')),
  add column cpf            text check (cpf is null or private.is_valid_cpf(cpf)),
  add column rg             text check (rg is null or char_length(rg) <= 30),
  add column rg_issuer      text check (rg_issuer is null or char_length(rg_issuer) <= 30),
  add column nationality    text check (nationality is null or char_length(nationality) <= 60),
  add column marital_status public.marital_status,
  add column profession     text check (profession is null or char_length(profession) <= 100);

comment on column public.company_settings.person_type is
  'pj = locadora pessoa jurídica (CNPJ, razão social); pf = locador pessoa física (CPF, nome completo em legal_name).';
comment on column public.company_settings.cpf is 'CPF do locador pessoa física, sem máscara.';
comment on column public.company_settings.legal_name is 'Razão social (pessoa jurídica) ou nome completo (pessoa física).';

-- -----------------------------------------------------------------------------
-- Modelo de contrato: nova versão em rascunho cuja qualificação da LOCADORA
-- serve para CNPJ ou CPF ({{locador.qualificacao}}). Modelos publicados não
-- mudam; o administrador revisa e publica o rascunho em Configurações > Contratos.
-- Só é criado se o modelo vigente ainda usa o trecho original.
-- -----------------------------------------------------------------------------
do $$
declare
  v_current public.contract_templates;
  v_old constant text := 'inscrita no CNPJ sob o nº {{locador.cnpj}}, com sede em {{locador.endereco}}';
  v_clauses jsonb;
begin
  select * into v_current from public.contract_templates where is_current;
  if not found or position(v_old in v_current.clauses::text) = 0 then
    return;
  end if;
  v_clauses := replace(v_current.clauses::text, v_old, '{{locador.qualificacao}}')::jsonb;
  insert into public.contract_templates (name, clauses, notes)
  values (
    left(v_current.name || ' (locador PF ou PJ)', 120),
    v_clauses,
    'Rascunho criado automaticamente a partir da versão ' || v_current.version
      || ': a qualificação da LOCADORA passa a usar {{locador.qualificacao}}, que escreve o CNPJ (pessoa jurídica) '
      || 'ou o CPF e demais dados (pessoa física). Revise e publique para gerar contratos com locador pessoa física.'
  );
end;
$$;
