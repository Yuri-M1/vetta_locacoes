-- =============================================================================
-- Ajustes de 22/12/2026: dois modelos de contrato.
-- Ao emitir o contrato da locação, a equipe escolhe entre "Contrato de locação" e
-- "Contrato de locação + compra" (compra do veículo ao fim do prazo). Cada tipo tem
-- o seu modelo vigente e o seu histórico de versões. Os dois modelos novos usam o
-- texto fornecido pelo locador, em seções numeradas (layout 'secoes'), com os dados
-- da locação (prazo, datas, valores) preenchidos pelo sistema.
-- O termo de vistoria continua fora do PDF do contrato (é emitido na entrega).
-- =============================================================================

create type public.contract_kind as enum ('locacao', 'locacao_compra');
comment on type public.contract_kind is 'locacao = locação simples; locacao_compra = locação com compra do veículo ao fim do prazo.';

-- -----------------------------------------------------------------------------
-- Modelos: tipo e diagramação
-- -----------------------------------------------------------------------------
alter table public.contract_templates
  add column kind   public.contract_kind not null default 'locacao',
  add column layout text not null default 'clausulas' check (layout in ('clausulas', 'secoes'));

comment on column public.contract_templates.kind is 'Tipo de contrato: cada tipo tem um modelo vigente.';
comment on column public.contract_templates.layout is
  'clausulas = "CLÁUSULA 1ª – TÍTULO" com quadro-resumo; secoes = títulos de seção sem numeração automática '
  '(o texto traz a numeração 1.1, 1.2...), título vazio permitido (preâmbulo) e ficha de descrição do veículo em anexo.';

drop index public.contract_templates_current_key;
create unique index contract_templates_current_key on public.contract_templates (kind) where is_current;

-- Rascunho criado automaticamente em 20261227000200 (qualificação do locador PF/PJ): substituído pelos modelos novos.
delete from public.contract_templates
 where published_at is null and kind = 'locacao' and name like '%(locador PF ou PJ)';

create or replace function private.guard_contract_template()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  c jsonb;
  v_min_title integer;
begin
  if tg_op = 'INSERT' then
    new.version := coalesce((select max(version) from public.contract_templates), 0) + 1;
    new.published_at := null;
    new.published_by := null;
    new.is_current := false;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.version := old.version;
    new.kind := old.kind;
    new.layout := old.layout;
    new.updated_by := coalesce((select auth.uid()), old.updated_by);
    if old.published_at is not null then
      -- Só a publicação (RPC) mexe em is_current; conteúdo publicado é imutável.
      if coalesce(current_setting('vetta.template_publish', true), '') <> 'on'
         or (new.name, new.clauses, new.notes, new.legal_reviewed, new.published_at, new.published_by)
            is distinct from (old.name, old.clauses, old.notes, old.legal_reviewed, old.published_at, old.published_by) then
        raise exception 'Modelo publicado não pode ser alterado. Crie uma nova versão.' using errcode = 'P0001';
      end if;
    elsif coalesce(current_setting('vetta.template_publish', true), '') <> 'on'
          and (new.published_at, new.published_by, new.is_current) is distinct from (old.published_at, old.published_by, old.is_current) then
      raise exception 'Use a ação de publicar o modelo.' using errcode = 'P0001';
    end if;
  end if;

  -- Layout 'secoes': o preâmbulo é uma seção sem título.
  v_min_title := case when new.layout = 'secoes' then 0 else 2 end;
  if jsonb_typeof(new.clauses) <> 'array' or jsonb_array_length(new.clauses) not between 1 and 60 then
    raise exception 'O modelo precisa ter de 1 a 60 cláusulas.' using errcode = '23514';
  end if;
  for c in select value from jsonb_array_elements(new.clauses) loop
    -- coalesce: chave ausente dá null, e "null <> 'string'" não é verdadeiro.
    if coalesce(jsonb_typeof(c), '') <> 'object' or coalesce(jsonb_typeof(c -> 'title'), '') <> 'string'
       or coalesce(jsonb_typeof(c -> 'text'), '') <> 'string'
       or char_length(btrim(c ->> 'title')) not between v_min_title and 150 or char_length(btrim(c ->> 'text')) not between 2 and 10000 then
      raise exception 'Cada cláusula precisa de título (até 150 caracteres) e texto (até 10.000).' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

-- Publicação: vira o modelo vigente do seu tipo; o anterior do mesmo tipo fica no histórico.
create or replace function public.contract_template_publish(p_id uuid, p_legal_reviewed boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.contract_templates;
begin
  if not private.has_role('admin') then
    raise exception 'Somente o administrador publica modelos de contrato.' using errcode = '42501';
  end if;
  select * into t from public.contract_templates where id = p_id for update;
  if not found then
    raise exception 'Modelo não encontrado.' using errcode = 'P0002';
  end if;
  if t.published_at is not null then
    raise exception 'Este modelo já foi publicado.' using errcode = 'P0001';
  end if;
  perform set_config('vetta.template_publish', 'on', true);
  update public.contract_templates set is_current = false where is_current and kind = t.kind;
  update public.contract_templates
     set published_at = now(), published_by = auth.uid(), is_current = true, legal_reviewed = coalesce(p_legal_reviewed, false)
   where id = t.id;
  perform set_config('vetta.template_publish', 'off', true);
  perform public.log_event('contract_template.published', 'contract_templates', t.id::text,
    jsonb_build_object('version', t.version, 'kind', t.kind, 'legal_reviewed', coalesce(p_legal_reviewed, false)));
end;
$$;

-- Nova versão (rascunho) a partir de um modelo existente: um rascunho por tipo.
create or replace function public.contract_template_new_draft(p_from uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.contract_templates;
  v_id uuid;
begin
  if not private.has_role('admin') then
    raise exception 'Somente o administrador edita modelos de contrato.' using errcode = '42501';
  end if;
  select * into t from public.contract_templates where id = p_from;
  if not found then
    raise exception 'Modelo não encontrado.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.contract_templates where published_at is null and kind = t.kind) then
    raise exception 'Já existe um rascunho deste tipo de contrato. Publique ou exclua o rascunho antes de criar outro.' using errcode = 'P0001';
  end if;
  insert into public.contract_templates (name, kind, layout, clauses, notes)
  values (t.name, t.kind, t.layout, t.clauses, t.notes) returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Locação: tipo de contrato escolhido
-- -----------------------------------------------------------------------------
alter table public.rentals
  add column contract_kind public.contract_kind not null default 'locacao';
comment on column public.rentals.contract_kind is 'Modelo de contrato da locação: locação simples ou locação + compra.';

-- -----------------------------------------------------------------------------
-- Empresa: representante legal (pessoa jurídica), impresso na qualificação da LOCADORA
-- -----------------------------------------------------------------------------
alter table public.company_settings
  add column legal_rep_name text check (legal_rep_name is null or char_length(btrim(legal_rep_name)) between 3 and 150),
  add column legal_rep_cpf  text check (legal_rep_cpf is null or private.is_valid_cpf(legal_rep_cpf));
comment on column public.company_settings.legal_rep_name is 'Representante legal da locadora pessoa jurídica (contratos).';
comment on column public.company_settings.legal_rep_cpf is 'CPF do representante legal, sem máscara.';

-- Contrato assinado: o tipo de contrato também fica travado.
create or replace function private.guard_rental_signed_contract()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('vetta.rental_operation', true), '') = 'on' or not private.rental_is_pre_active(old.status) then
    return new;
  end if;
  if (new.driver_id, new.vehicle_id, new.start_date, new.expected_end_date, new.billing_period, new.rent_amount,
      new.fee_amount, new.fee_description, new.discount_amount, new.first_due_date, new.deposit_amount, new.payment_method,
      new.km_limit, new.excess_km_fee, new.late_fine_percent, new.late_interest_percent, new.maintenance_policy,
      new.fuel_policy, new.insurance_terms, new.contract_kind)
     is distinct from
     (old.driver_id, old.vehicle_id, old.start_date, old.expected_end_date, old.billing_period, old.rent_amount,
      old.fee_amount, old.fee_description, old.discount_amount, old.first_due_date, old.deposit_amount, old.payment_method,
      old.km_limit, old.excess_km_fee, old.late_fine_percent, old.late_interest_percent, old.maintenance_policy,
      old.fuel_policy, old.insurance_terms, old.contract_kind)
     and exists (select 1 from public.contracts where rental_id = old.id and status = 'assinado') then
    raise exception 'O contrato desta locação já foi assinado. Para alterar as condições, cancele o contrato e gere um novo.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Geração: o modelo precisa ser do tipo de contrato da locação.
create or replace function public.contract_register_generated(
  p_rental uuid, p_version_id uuid, p_version integer, p_template uuid, p_data jsonb, p_path text, p_sha256 text, p_size integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.rentals := private.lock_rental(p_rental);
  t public.contract_templates;
  c public.contracts;
  cur public.contract_versions;
  v_next integer;
begin
  if r.status in ('encerrada', 'cancelada') then
    raise exception 'Locação encerrada ou cancelada não recebe novo contrato.' using errcode = 'P0001';
  end if;
  select * into t from public.contract_templates where id = p_template;
  if not found or t.published_at is null then
    raise exception 'Modelo de contrato não publicado.' using errcode = 'P0001';
  end if;
  if t.kind is distinct from r.contract_kind then
    raise exception 'O modelo escolhido não corresponde ao tipo de contrato da locação.' using errcode = 'P0001';
  end if;
  if p_version_id is null or p_path is distinct from (r.id::text || '/' || p_version_id::text || '/original.pdf') then
    raise exception 'Caminho do arquivo do contrato inválido.' using errcode = '22023';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_size is null or p_size <= 0 then
    raise exception 'Hash ou tamanho do arquivo inválido.' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Dados do contrato inválidos.' using errcode = '22023';
  end if;
  if exists (select 1 from public.contracts where rental_id = r.id and status = 'assinado') then
    raise exception 'Já existe contrato assinado para esta locação. Cancele-o antes de gerar uma nova versão.'
      using errcode = 'P0001';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'contracts' and name = p_path) then
    raise exception 'O arquivo do contrato não foi encontrado no armazenamento.' using errcode = 'P0002';
  end if;

  select * into c from public.contracts where rental_id = r.id for update;
  if not found then
    insert into public.contracts (number, rental_id, driver_id, vehicle_id) values (r.number, r.id, r.driver_id, r.vehicle_id)
    returning * into c;
  end if;

  if c.current_version_id is not null then
    select * into cur from public.contract_versions where id = c.current_version_id for update;
    if cur.status = 'assinado' then
      raise exception 'Já existe contrato assinado para esta locação. Cancele-o antes de gerar uma nova versão.'
        using errcode = 'P0001';
    end if;
  end if;

  select coalesce(max(version), 0) + 1 into v_next from public.contract_versions where contract_id = c.id;
  -- O número da versão está impresso no PDF: precisa ser o próximo (outra geração simultânea muda isso).
  if p_version is distinct from v_next then
    raise exception 'Outra versão do contrato foi gerada ao mesmo tempo. Atualize a página e tente novamente.' using errcode = '40001';
  end if;
  insert into public.contract_versions (id, contract_id, version, template_id, data)
  values (p_version_id, c.id, v_next, t.id, p_data);
  insert into public.contract_documents (version_id, kind, storage_path, sha256, size_bytes, file_name)
  values (p_version_id, 'original', p_path, p_sha256, p_size,
          private.contract_number(c.number) || '-v' || v_next || '.pdf');

  if cur.id is not null and cur.status in ('gerado', 'enviado_whatsapp', 'aguardando_assinatura') then
    update public.contract_versions
       set status = 'substituido', superseded_at = now(), superseded_by = p_version_id
     where id = cur.id;
  end if;

  update public.contracts set current_version_id = p_version_id, driver_id = r.driver_id, vehicle_id = r.vehicle_id
   where id = c.id;
  perform private.contract_set_status(p_version_id, 'gerado');
  perform private.log_rental_event(r.id, 'contrato',
    format('Contrato %s versão %s gerado (modelo v%s)%s.', private.contract_number(c.number), v_next, t.version,
      case when cur.id is not null and cur.status in ('gerado', 'enviado_whatsapp', 'aguardando_assinatura')
           then format('; substitui a versão %s', cur.version) else '' end),
    jsonb_build_object('contract_id', c.id, 'version_id', p_version_id, 'version', v_next, 'sha256', p_sha256));
  return p_version_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Modelos fornecidos pelo locador (minutas pendentes de revisão jurídica), publicados
-- como vigentes de cada tipo. O modelo anterior de locação fica no histórico.
-- -----------------------------------------------------------------------------
insert into public.contract_templates (name, kind, layout, clauses, notes)
values (
  'Contrato de locação', 'locacao', 'secoes',
  $tpl$[{"title":"LOCADORA","text":"Nome / Razão social: {{locador.razao_social}}\nCPF/CNPJ: {{locador.cpf_cnpj}}\nEndereço: {{locador.endereco}}\nRepresentante legal: {{locador.representante}}"},{"title":"LOCATÁRIO","text":"Nome: {{locatario.nome}}\nCPF: {{locatario.cpf}}\nCNH: {{locatario.cnh}}\nEndereço: {{locatario.endereco}}"},{"title":"","text":"Pelo presente instrumento de locação, as partes acima qualificadas ajustam a disponibilização do(s) veículo(s) descrito(s) e caracterizado(s) no anexo “Ficha de Descrição dos Veículos Locados”, que integra este contrato, mediante as seguintes cláusulas e condições:"},{"title":"Condições gerais","text":"1.1. O(s) veículo(s) contratado(s) encontra(m)-se em perfeitas condições mecânicas e de uso, conforme a ficha de vistoria anexa a este contrato, e deverá(ão) ser assim devolvido(s) pelo locatário, na sede da locadora.\n\n1.2. Manutenção preventiva e corretiva por conta da locadora.\n\n1.3. A locação de veículo é realizada para uso normal e comercial, em vias que tenham condições normais de trafegabilidade/rodagem e com as devidas cautelas, respeitando as determinações das autoridades de trânsito.\n\n1.4. Fica expressamente vedada a sublocação ou cessão a qualquer título.\n\n1.5. Faz parte integrante deste contrato a ficha de vistoria e tarifário, assinada em 2 (duas) vias no momento da entrega e do recebimento do veículo pelo locatário.\n\n1.6. Prazo de locação: a locação será pelo prazo estimado de {{locacao.duracao}}, de {{locacao.inicio}} a {{locacao.termino}}. Após este período, o contrato é renovado automaticamente, com aprovação prévia de ambas as partes, podendo ser feita por aviso prévio por WhatsApp. Os reajustes anuais serão feitos pelo IGP-M.\n\n1.7. Multa contratual: o veículo somente poderá ser devolvido após o término do período contratual; caso seja devolvido antes do término do contrato, o locatário arcará com multa equivalente ao valor da caução, de {{locacao.valor_caucao}}.\n\n1.8. Manutenções: as manutenções de pneu e suspensão são divididas entre locador e locatário. As demais manutenções ficam a cargo do locador."},{"title":"Preços da locação","text":"2.1. O valor total da locação é de {{locacao.valor_total}} e está integralmente de acordo com a tabela contida na “Ficha de Descrição dos Veículos Locados”, em anexo, que faz parte integrante e indispensável deste instrumento. O locatário declara que aceita e tem pleno conhecimento, devendo o valor ser pago {{locacao.periodicidade_adverbio}}, {{locacao.vencimento}}, até as 21h (horário de Brasília).\n\n2.2. O preço da locação refere-se a períodos {{locacao.periodicidade_plural}}, cujos valores e limites de quilometragem estão apontados na “Ficha de Descrição dos Veículos Locados”. Os valores da locação são compostos pela locação {{locacao.periodicidade}} e pelos quilômetros excedentes, que serão cobrados, se houver, por cada quilômetro que ultrapasse os limites especificados.\n\n2.3. Forma de pagamento: a locação será paga sempre que se encerrar o período {{locacao.periodicidade}}, no valor de {{locacao.valor_periodo}}. O atraso do pagamento acarretará multa de 10% por dia de atraso sobre o valor do período."},{"title":"Devolução do veículo","text":"3.1. Com uma tolerância de no máximo 2 (duas) horas, contada da data e hora de recebimento do veículo até a data e hora da devolução do mesmo na sede da locadora, independentemente da modalidade de contratação especificada na “Ficha de Descrição dos Veículos Locados”, o locatário pagará a tarifa adicional (diária excedente) integral por um dia de atraso.\n\n3.2. A prorrogação da locação dependerá de prévia e expressa anuência da locadora.\n\n3.3. Ultrapassando o prazo de devolução do veículo, o locatário será automaticamente considerado depositário do bem, com suas decorrentes responsabilidades civis e criminais, sofrendo os encargos de mora, sujeito à busca e apreensão do bem pela locadora."},{"title":"Responsabilidade do locatário","text":"É do locatário a integral e exclusiva responsabilidade:\n\n4.1. Pelo pagamento das diárias apuradas, computando-se, além destas, os valores referentes a combustível, quilometragem excedente, valor da franquia do seguro e outros valores que venham a surgir durante ou após a locação.\n\n4.2. Pelos bens pessoais durante ou após a locação.\n\n4.3. O locatário assume integral e isoladamente toda responsabilidade civil e criminal decorrente do uso do veículo locado, inclusive por danos causados a terceiros que ultrapassem os valores contidos na apólice do seguro do veículo.\n\n4.4. O locatário deverá seguir os seguintes procedimentos em caso de furto ou roubo do veículo:\n\n4.4.1. Comunicar o fato, através de ocorrência policial, à autoridade pública competente e comunicar em igual prazo à locadora.\n\n4.4.2. Enviar a certidão ou boletim de ocorrência à locadora.\n\n4.5. O locatário deverá seguir os seguintes procedimentos em caso de colisão ou acidente envolvendo o veículo locado, com ou sem participação de terceiros:\n\n4.5.1. Solicitar a presença, no local do evento, do agente de trânsito competente, ou registrar boletim de ocorrência on-line, desde que não haja vítimas, prestando depoimento para fins de levantamento técnico/pericial, se for o caso."},{"title":"Abrangência e cobertura de seguro","text":"A locação terá cobertura de seguro, com proteção da seguinte forma e nas seguintes condições:\n\n5.1. Cobertura total no território nacional contra colisão, incêndio, roubo ou furto, com participação obrigatória: Casco - Incluso, Perda Parcial 10% e Perda Total 10%, ambos sobre o valor da tabela FIPE do veículo verificada na data do sinistro.\n\n5.2. Cobertura de danos pessoais causados aos ocupantes do carro alugado até o limite previsto na apólice de seguro.\n\n5.3. Cobertura de danos materiais e corporais causados a terceiros até o limite previsto na apólice de seguro."},{"title":"Hipóteses em que não haverá cobertura de seguro","text":"6.1. Danos ocorridos em caminhos não oficiais ou não abertos ao tráfego.\n\n6.2. Lucros cessantes resultantes da paralisação do veículo.\n\n6.3. Danos a pneus, câmaras de ar e vidros, salvo nos casos de roubo/furto total do veículo.\n\n6.4. Danos sofridos pelo veículo quando estiver sendo rebocado por veículo não apropriado.\n\n6.5. Danos sofridos pelo veículo quando estiver sendo rebocado por veículo não apropriado.\n\n6.6. Despesas não decorrentes do sinistro ocorrido.\n\n6.7. Danos causados aos acessórios e/ou equipamentos não fixados em caráter permanente ou removíveis.\n\n6.8. Danos causados pelo locatário a seus ascendentes, descendentes, cônjuge e irmãos, ou a pessoas que dele dependam economicamente.\n\n6.9. Danos causados a empregados ou prepostos do locatário, quando a seu serviço.\n\n6.10. Danos causados a sócios ou dirigentes da empresa do locatário.\n\n6.11. Danos a bens de terceiros em poder do locatário.\n\n6.12. Acidentes diretamente ocasionados pela inobservância às disposições legais.\n\n6.13. Multas, fianças e despesas relativas a ações ou processos criminais impostas ao segurado.\n\n6.14. Danos sofridos por pessoas transportadas em locais não apropriados."},{"title":"A perda da cobertura obrigará o locatário","text":"7.1. Nos casos em que ocorrer a perda de cobertura do seguro, previstos na cláusula 6 deste instrumento, havendo perda total do veículo, bem objeto deste contrato, o locatário ficará responsável pelo pagamento integral do bem à locadora, tendo-se por base os valores expressos na tabela FIPE do veículo verificada na data do sinistro.\n\n7.2. Às suas expensas, os reparos e consertos pendentes para repor o veículo no perfeito estado de funcionamento e conservação em que o recebeu e obrigou-se a devolvê-lo, sem direito à retenção ou indenização, a qualquer título, em virtude de benfeitorias realizadas no veículo, ainda que necessárias.\n\n7.3. Na hipótese de descumprimento pelo locatário das disposições previstas na cláusula anterior, fica a locadora expressamente autorizada a mandar executar, em oficina de sua confiança, todos os reparos que se façam necessários para restituí-lo ao estado original, correndo as despesas por conta única e exclusiva do locatário."},{"title":"Emissão de títulos","text":"8.1. O locatário autoriza desde já a {{locador.razao_social}} a emitir letras de câmbio com vencimento à vista.\n\n8.2. Na hipótese de ocorrência de quaisquer fatos que venham a surgir após ou durante a locação e que importem em valores pecuniários cuja responsabilidade é exclusivamente daquele autorizado, desde já o aceite da mesma e o consequente aponte para o protesto, reconhecendo-a firme e valiosa para todos os efeitos legais.\n\n8.3. O locatário outorga expressamente à locadora, também em caráter irrevogável e irretratável, poderes para a cobrança limitada a até 30 (trinta) diárias, a título de lucros cessantes, calculados pela simples multiplicação dos dias em que o veículo permanecer parado para a realização dos reparos necessários pelo valor da diária vigente para o veículo descrito neste contrato."},{"title":"Multas de trânsito","text":"9.1. O locatário, desde já, assume responsabilidade por todas e quaisquer infrações de trânsito cometidas na condução do(s) veículo(s) identificado(s) na Ficha de Descrição dos Veículos Locados, objeto(s) deste instrumento, bem como pela pontuação delas decorrente e demais efeitos previstos na legislação vigente, inclusive nos termos dos artigos 5º e 6º da Resolução nº 149/2003 do Conselho Nacional de Trânsito - CONTRAN.\n\n9.2. O locatário e/ou motorista(s), pelo presente, nomeiam e constituem sua bastante procuradora a locadora, {{locador.razao_social}}, para em seu nome assinar o termo de apresentação do condutor/infrator nos casos de multas de trânsito em geral, oriundas e praticadas na vigência deste contrato, nos termos do art. 257, §§ 7º e 8º, do Código de Trânsito Brasileiro, autorizando o repasse da pontuação das notificações de trânsito recebidas no período da locação para a carteira de habilitação vinculada ao contrato.\n\n9.3. No caso de o Detran não aceitar a identificação do condutor, fica sob responsabilidade do locador o pagamento da infração por penalidade de não apresentação do condutor."},{"title":"Condições finais","text":"10.1. O presente contrato estará rescindido de pleno direito, independentemente de qualquer notificação ou intimação judicial e/ou extrajudicial, nas seguintes hipóteses:\n\n10.1.1. Se o locatário infringir qualquer das cláusulas e condições aqui estipuladas.\n\n10.1.2. Em caso de falência, recuperação judicial ou, no caso de pessoa física, insolvência do locatário, caracterizando-se a última pela ocorrência repetida de protestos cambiais e de ações de execução.\n\n10.2. O combustível será fornecido pelo locatário, não incluído no preço da tarifa; entretanto, caso haja diferença quando da devolução do veículo à locadora, constará item no somatório do preço final correspondente à diferença de combustível havida, computando-se adicional de 40% (quarenta por cento) sobre o valor do litro do combustível vigente na data de devolução do veículo.\n\n10.3. Os direitos decorrentes da locação ora contratada são intransferíveis, salvo prévia e expressa autorização da locadora.\n\n10.4. As partes elegem o foro da Comarca de {{locador.foro}} para dirimir qualquer dúvida ou questão resultante deste instrumento, por maior que seja ou venha a ser o privilégio de qualquer das partes contratantes.\n\n10.5. Assim, justos e contratados, as partes assinam o presente contrato em 2 (duas) vias de igual teor e forma, bem como a(s) Ficha(s) de Descrição dos Veículos Locados que o integram, juntamente com 1 (uma) testemunha instrumentária, para os devidos fins de direito."}]$tpl$::jsonb,
  'Modelo padrão de contrato para locação simples. Texto fornecido pelo locador em 22/12/2026; prazos, datas e valores vêm da locação. Não é parecer jurídico: submeta à revisão de advogado antes do uso comercial.'
);

insert into public.contract_templates (name, kind, layout, clauses, notes)
values (
  'Contrato de locação + compra', 'locacao_compra', 'secoes',
  $tpl$[{"title":"LOCADORA","text":"Nome / Razão social: {{locador.razao_social}}\nCPF/CNPJ: {{locador.cpf_cnpj}}\nEndereço: {{locador.endereco}}\nRepresentante legal: {{locador.representante}}"},{"title":"LOCATÁRIO","text":"Nome: {{locatario.nome}}\nCPF: {{locatario.cpf}}\nCNH: {{locatario.cnh}}\nEndereço: {{locatario.endereco}}"},{"title":"","text":"Pelo presente instrumento de locação com compra, as partes acima qualificadas ajustam a disponibilização do(s) veículo(s) descrito(s) e caracterizado(s) no anexo “Ficha de Descrição dos Veículos Locados”, que integra este contrato, mediante as seguintes cláusulas e condições:"},{"title":"Condições gerais","text":"1.1. O(s) veículo(s) contratado(s) encontra(m)-se em perfeitas condições mecânicas e de uso, conforme a ficha de vistoria anexa a este contrato, e deverá(ão) ser assim mantido(s) pelo locatário, devendo o veículo passar por vistorias periódicas.\n\n1.2. Manutenção preventiva e corretiva por conta do motorista.\n\n1.3. A locação de veículo é realizada para uso normal e comercial, em vias que tenham condições normais de trafegabilidade/rodagem e com as devidas cautelas, respeitando as determinações das autoridades de trânsito.\n\n1.4. Fica expressamente vedada a sublocação ou cessão a qualquer título.\n\n1.5. Faz parte integrante deste contrato a ficha de vistoria e tarifário, assinada em 2 (duas) vias no momento da entrega e do recebimento do veículo pelo locatário.\n\n1.6. Prazo de locação: a locação terá prazo de {{locacao.duracao}}, de {{locacao.inicio}} a {{locacao.termino}}. Após este período, o contrato de locação é finalizado e o veículo passa a ser de propriedade do locatário, devendo ser transferido em até 2 (dois) dias após o término do contrato de locação. A não transferência no prazo implica multa de R$ 100,00 (cem reais) por dia de atraso, a ser quitada no ato da transferência ao locador, se assim se fizer necessário.\n\n1.7. Multa contratual: o veículo não poderá ser devolvido antes do término do período contratual; caso seja devolvido antes do término do contrato, o locatário arcará com multa equivalente ao valor da caução, de {{locacao.valor_caucao}}.\n\n1.8. Seguro: as despesas de seguro correm por conta do motorista.\n\n1.8.1. O seguro incluído no carro é de escolha da locadora e não poderá ser trocado sem aviso prévio e aceite da mesma.\n\n1.9. IPVA e multas: os encargos do veículo correm por conta do motorista.\n\n1.9.1. O veículo que não estiver com sua documentação paga em dia pelo locador poderá ser bloqueado e recolhido pela locadora até que o débito seja quitado junto aos órgãos governamentais (DETRAN).\n\n1.9.2. As multas do veículo devem sempre ser pagas logo após serem incluídas no sistema do DETRAN, ficando vedado pagá-las todas juntas no prazo final do IPVA; o não cumprimento acarretará bloqueio e recolhimento do veículo pela locadora até que o débito seja quitado junto aos órgãos governamentais (DETRAN).\n\n1.10. Pagamentos: o pagamento deverá ser feito {{locacao.periodicidade_adverbio}}.\n\n1.10.1. O não pagamento acarretará bloqueio e recolhimento do veículo pela locadora até que o débito seja quitado.\n\n1.11. Transferência: após a finalização do contrato de locação, sendo necessária a transferência do veículo junto ao DETRAN para que a propriedade seja efetivada em nome do locatário, os custos envolvidos são de total responsabilidade do locatário. O locatário declara que aceita e tem pleno conhecimento."},{"title":"Preços e prazos da locação","text":"2.1. A locação se dará por {{locacao.duracao}}, com pagamentos {{locacao.periodicidade_plural}} de {{locacao.valor_periodo}}, e está integralmente de acordo com a tabela contida na “Ficha de Descrição dos Veículos Locados”, em anexo, que faz parte integrante e indispensável deste instrumento. O locatário declara que aceita e tem pleno conhecimento, devendo o valor ser pago {{locacao.periodicidade_adverbio}}, {{locacao.vencimento}}, até as 21h (horário de Brasília).\n\n2.2. O preço da locação refere-se a períodos {{locacao.periodicidade_plural}}, cujos valores estão apontados na “Ficha de Descrição dos Veículos Locados”. Os valores da locação são compostos pela locação {{locacao.periodicidade}}.\n\n2.3. Forma de pagamento: a locação será paga {{locacao.vencimento}}, no valor de {{locacao.valor_periodo}}. O atraso do pagamento acarretará multa de 10% por dia de atraso sobre o valor do período.\n\n2.3.1. Tendo o motorista atrasado o pagamento por mais de 3 (três) vezes, e recebido aviso, a locação poderá ser interrompida pela locadora sem que a caução seja devolvida."},{"title":"Devolução do veículo","text":"3.0. Caso a locação com compra seja descontinuada, e somente nesse caso, o veículo será devolvido. O locatário declara que aceita e tem pleno conhecimento de que, caso desista do contrato, estará abrindo mão da sua caução.\n\n3.1. Com uma tolerância de no máximo 2 (duas) horas, contada da data e hora de recebimento do veículo até a data e hora da devolução do mesmo na sede da locadora, independentemente da modalidade de contratação especificada na “Ficha de Descrição dos Veículos Locados”, o locatário pagará a tarifa adicional (diária excedente) integral por um dia de atraso.\n\n3.2. A prorrogação da locação dependerá de prévia e expressa anuência da locadora.\n\n3.3. Ultrapassando o prazo de devolução do veículo, o locatário será automaticamente considerado depositário do bem, com suas decorrentes responsabilidades civis e criminais, sofrendo os encargos de mora, sujeito à busca e apreensão do bem pela locadora."},{"title":"Responsabilidade do locatário","text":"É do locatário a integral e exclusiva responsabilidade:\n\n4.1. Pelo pagamento das diárias apuradas, computando-se, além destas, os valores referentes a combustível, quilometragem excedente, valor da franquia do seguro e outros valores que venham a surgir durante ou após a locação.\n\n4.2. Pelos bens pessoais durante ou após a locação.\n\n4.3. O locatário assume integral e isoladamente toda responsabilidade civil e criminal decorrente do uso do veículo locado, inclusive por danos causados a terceiros que ultrapassem os valores contidos na apólice do seguro do veículo.\n\n4.4. O locatário deverá seguir os seguintes procedimentos em caso de furto ou roubo do veículo:\n\n4.4.1. Comunicar o fato, através de ocorrência policial, à autoridade pública competente e comunicar em igual prazo à locadora.\n\n4.4.2. Enviar a certidão ou boletim de ocorrência à locadora.\n\n4.5. O locatário deverá seguir os seguintes procedimentos em caso de colisão ou acidente envolvendo o veículo locado, com ou sem participação de terceiros:\n\n4.5.1. Solicitar a presença, no local do evento, do agente de trânsito competente, ou registrar boletim de ocorrência on-line, desde que não haja vítimas, prestando depoimento para fins de levantamento técnico/pericial, se for o caso."},{"title":"Abrangência e cobertura de seguro","text":"A locação terá cobertura de seguro, com proteção da seguinte forma e nas seguintes condições:\n\n5.1. Cobertura total no território nacional contra colisão, incêndio, roubo ou furto, com participação obrigatória: Casco - Incluso, Perda Parcial 10% e Perda Total 10%, ambos sobre o valor da tabela FIPE do veículo verificada na data do sinistro.\n\n5.2. Cobertura de danos pessoais causados aos ocupantes do carro alugado até o limite previsto na apólice de seguro.\n\n5.3. Cobertura de danos materiais e corporais causados a terceiros até o limite previsto na apólice de seguro."},{"title":"Hipóteses em que não haverá cobertura de seguro","text":"6.1. Danos ocorridos em caminhos não oficiais ou não abertos ao tráfego.\n\n6.2. Lucros cessantes resultantes da paralisação do veículo.\n\n6.3. Danos a pneus, câmaras de ar e vidros, salvo nos casos de roubo/furto total do veículo.\n\n6.4. Danos sofridos pelo veículo quando estiver sendo rebocado por veículo não apropriado.\n\n6.5. Danos sofridos pelo veículo quando estiver sendo rebocado por veículo não apropriado.\n\n6.6. Despesas não decorrentes do sinistro ocorrido.\n\n6.7. Danos causados aos acessórios e/ou equipamentos não fixados em caráter permanente ou removíveis.\n\n6.8. Danos causados pelo locatário a seus ascendentes, descendentes, cônjuge e irmãos, ou a pessoas que dele dependam economicamente.\n\n6.9. Danos causados a empregados ou prepostos do locatário, quando a seu serviço.\n\n6.10. Danos causados a sócios ou dirigentes da empresa do locatário.\n\n6.11. Danos a bens de terceiros em poder do locatário.\n\n6.12. Acidentes diretamente ocasionados pela inobservância às disposições legais.\n\n6.13. Multas, fianças e despesas relativas a ações ou processos criminais impostas ao segurado.\n\n6.14. Danos sofridos por pessoas transportadas em locais não apropriados."},{"title":"A perda da cobertura obrigará o locatário","text":"7.1. Nos casos em que ocorrer a perda de cobertura do seguro, previstos na cláusula 6 deste instrumento, havendo perda total do veículo, bem objeto deste contrato, o locatário ficará responsável pelo pagamento integral do bem à locadora, tendo-se por base os valores expressos na tabela FIPE do veículo verificada na data do sinistro.\n\n7.2. Às suas expensas, os reparos e consertos pendentes para repor o veículo no perfeito estado de funcionamento e conservação em que o recebeu e obrigou-se a devolvê-lo, sem direito à retenção ou indenização, a qualquer título, em virtude de benfeitorias realizadas no veículo, ainda que necessárias.\n\n7.3. Na hipótese de descumprimento pelo locatário das disposições previstas na cláusula anterior, fica a locadora expressamente autorizada a mandar executar, em oficina de sua confiança, todos os reparos que se façam necessários para restituí-lo ao estado original, correndo as despesas por conta única e exclusiva do locatário."},{"title":"Emissão de títulos","text":"8.1. O locatário autoriza desde já a {{locador.razao_social}} a emitir letras de câmbio com vencimento à vista.\n\n8.2. Na hipótese de ocorrência de quaisquer fatos que venham a surgir após ou durante a locação e que importem em valores pecuniários cuja responsabilidade é exclusivamente daquele autorizado, desde já o aceite da mesma e o consequente aponte para o protesto, reconhecendo-a firme e valiosa para todos os efeitos legais.\n\n8.3. O locatário outorga expressamente à locadora, também em caráter irrevogável e irretratável, poderes para a cobrança limitada a até 30 (trinta) diárias, a título de lucros cessantes, calculados pela simples multiplicação dos dias em que o veículo permanecer parado para a realização dos reparos necessários pelo valor da diária vigente para o veículo descrito neste contrato."},{"title":"Multas de trânsito","text":"9.1. O locatário, desde já, assume responsabilidade por todas e quaisquer infrações de trânsito cometidas na condução do(s) veículo(s) identificado(s) na Ficha de Descrição dos Veículos Locados, objeto(s) deste instrumento, bem como pela pontuação delas decorrente e demais efeitos previstos na legislação vigente, inclusive nos termos dos artigos 5º e 6º da Resolução nº 149/2003 do Conselho Nacional de Trânsito - CONTRAN.\n\n9.2. O locatário e/ou motorista(s), pelo presente, nomeiam e constituem sua bastante procuradora a locadora, {{locador.razao_social}}, para em seu nome assinar o termo de apresentação do condutor/infrator nos casos de multas de trânsito em geral, oriundas e praticadas na vigência deste contrato, nos termos do art. 257, §§ 7º e 8º, do Código de Trânsito Brasileiro, autorizando o repasse da pontuação das notificações de trânsito recebidas no período da locação para a carteira de habilitação vinculada ao contrato.\n\n9.3. No caso de o Detran não aceitar a identificação do condutor, fica sob responsabilidade do locador o pagamento da infração por penalidade de não apresentação do condutor."},{"title":"Condições finais","text":"10.1. O presente contrato estará rescindido de pleno direito, independentemente de qualquer notificação ou intimação judicial e/ou extrajudicial, nas seguintes hipóteses:\n\n10.1.1. Se o locatário infringir qualquer das cláusulas e condições aqui estipuladas.\n\n10.1.2. Em caso de falência, recuperação judicial ou, no caso de pessoa física, insolvência do locatário, caracterizando-se a última pela ocorrência repetida de protestos cambiais e de ações de execução.\n\n10.2. O combustível será fornecido pelo locatário, não incluído no preço da tarifa; entretanto, caso haja diferença quando da devolução do veículo à locadora, constará item no somatório do preço final correspondente à diferença de combustível havida, computando-se adicional de 40% (quarenta por cento) sobre o valor do litro do combustível vigente na data de devolução do veículo.\n\n10.3. Os direitos decorrentes da locação ora contratada são intransferíveis, salvo prévia e expressa autorização da locadora.\n\n10.4. As partes elegem o foro da Comarca de {{locador.foro}} para dirimir qualquer dúvida ou questão resultante deste instrumento, por maior que seja ou venha a ser o privilégio de qualquer das partes contratantes.\n\n10.5. Assim, justos e contratados, as partes assinam o presente contrato em 2 (duas) vias de igual teor e forma, bem como a(s) Ficha(s) de Descrição dos Veículos Locados que o integram, juntamente com 1 (uma) testemunha instrumentária, para os devidos fins de direito."}]$tpl$::jsonb,
  'Modelo para operação de aluguel com compra do veículo ao fim do prazo (ex.: 48 meses). Texto fornecido pelo locador em 22/12/2026; prazos, datas e valores vêm da locação. Não é parecer jurídico: submeta à revisão de advogado antes do uso comercial.'
);

select set_config('vetta.template_publish', 'on', true);
update public.contract_templates set is_current = false where is_current;
update public.contract_templates t
   set published_at = now(), is_current = true
 where t.layout = 'secoes' and t.published_at is null
   and t.version = (select max(version) from public.contract_templates x where x.kind = t.kind and x.layout = 'secoes');
select set_config('vetta.template_publish', 'off', true);
