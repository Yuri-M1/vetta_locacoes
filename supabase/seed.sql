-- =============================================================================
-- DADOS DE DEMONSTRAÇÃO — somente ambiente local (executado por `supabase db reset`).
-- Nunca é aplicado por `supabase db push`. Todos os registros levam "(DEMO)".
-- Usuários de demonstração: `pnpm db:usuarios-demo`.
-- =============================================================================

-- Tudo pertence à locadora legada (Vetta Locações) da arquitetura multi-tenant.
select set_config('app.tenant_id', '00000000-0000-4000-a000-000000000001', false);

update public.company_settings set
  legal_name = 'Frota Exemplo Locações Ltda (DEMO)',
  trade_name = 'Frota Exemplo (DEMO)',
  cnpj = '11222333000181',
  legal_rep_name = 'Roberta Martins (DEMO)',
  legal_rep_cpf = '39053344705',
  email = 'contato@vetta.demo',
  phone = '+5511987650000',
  address_zip = '01310100',
  address_street = 'Avenida Paulista',
  address_number = '1000',
  address_district = 'Bela Vista',
  address_city = 'São Paulo',
  address_state = 'SP',
  pix_key_type = 'email',
  pix_key = 'financeiro@vetta.demo',
  contract_jurisdiction = 'Comarca de São Paulo/SP'
where id = 1;

insert into public.drivers
  (id, full_name, cpf, rg, rg_issuer, birth_date, marital_status, email, mobile_phone, whatsapp,
   address_zip, address_street, address_number, address_district, address_city, address_state,
   cnh_number, cnh_category, cnh_expiry_date, cnh_ear, apps, experience_years, status, status_reason, notes)
values
  ('d0000000-0000-4000-8000-000000000001', 'Carlos Eduardo Lima (DEMO)', '12345678909', '123456789', 'SSP/SP', '1988-03-14', 'casado',
   'carlos.demo@vetta.demo', '+5511987650001', '+5511987650001', '04101000', 'Rua Vergueiro', '2000', 'Vila Mariana', 'São Paulo', 'SP',
   '10000000001', 'B', current_date + 400, true, '{uber,99}', 6, 'ativo', null, null),
  ('d0000000-0000-4000-8000-000000000002', 'Fernanda Souza Rocha (DEMO)', '98765432100', '987654321', 'SSP/SP', '1992-07-22', 'solteiro',
   'fernanda.demo@vetta.demo', '+5511987650002', null, '05407002', 'Rua Teodoro Sampaio', '500', 'Pinheiros', 'São Paulo', 'SP',
   '10000000002', 'AB', current_date + 15, true, '{uber}', 3, 'ativo', null, 'CNH vence em breve — cenário de alerta.'),
  ('d0000000-0000-4000-8000-000000000003', 'João Pedro Alves (DEMO)', '45612378955', '456123789', 'SSP/RJ', '1985-11-02', 'divorciado',
   null, '+5521987650003', '+5521987650003', '20040002', 'Avenida Rio Branco', '100', 'Centro', 'Rio de Janeiro', 'RJ',
   '10000000003', 'B', current_date - 10, true, '{99}', 10, 'ativo', null, 'CNH vencida — cenário de alerta.'),
  ('d0000000-0000-4000-8000-000000000004', 'Mariana Costa Ribeiro (DEMO)', '32165498791', '321654987', 'SSP/SP', '1998-01-30', 'uniao_estavel',
   'mariana.demo@vetta.demo', '+5511987650004', null, null, null, null, null, null, null,
   '10000000004', 'B', current_date + 900, false, '{uber,indrive}', 1, 'em_analise', null, 'Aguardando comprovante de residência.'),
  ('d0000000-0000-4000-8000-000000000005', 'Ricardo Mendes Neto (DEMO)', '74185296355', '741852963', 'SSP/MG', '1979-09-09', 'casado',
   'ricardo.demo@vetta.demo', '+5531987650005', '+5531987650005', '30130000', 'Avenida Afonso Pena', '1500', 'Centro', 'Belo Horizonte', 'MG',
   '10000000005', 'D', current_date + 700, true, '{uber,99}', 12, 'bloqueado', 'Pendências financeiras de locação anterior (DEMO).', null);

insert into public.vehicles
  (id, brand, model, version, manufacture_year, model_year, color, plate, renavam, chassis, fuel, engine, odometer_km,
   licensing_due_date, ipva_due_date, has_insurance, insurer, insurance_policy_number, insurance_due_date,
   acquisition_date, acquisition_value, acquisition_type, status, notes)
values
  ('a0000000-0000-4000-8000-000000000001', 'Chevrolet', 'Onix', '1.0 Turbo LT', 2023, 2024, 'Branco', 'BRA2E19', '01234567897', '9BGEA48A0PG100001', 'flex', '1.0 Turbo', 38500,
   current_date + 200, current_date + 90, true, 'Porto Seguro (DEMO)', 'APL-0001', current_date + 300, current_date - 400, 89900.00, 'financiado', 'disponivel', null),
  ('a0000000-0000-4000-8000-000000000002', 'Hyundai', 'HB20', '1.0 Comfort', 2022, 2023, 'Prata', 'RIO4F22', '09876543216', '9BHBG51CAPP100002', 'flex', '1.0', 61200,
   current_date + 20, current_date + 120, true, 'Allianz (DEMO)', 'APL-0002', current_date + 25, current_date - 700, 72500.00, 'a_vista', 'disponivel', 'Licenciamento e seguro vencendo — cenário de alerta.'),
  ('a0000000-0000-4000-8000-000000000003', 'Fiat', 'Cronos', '1.3 Drive', 2022, 2022, 'Cinza', 'SPO1A23', '04567891235', '8AP359A1CNU100003', 'flex', '1.3', 84300,
   current_date - 5, current_date + 60, false, null, null, null, current_date - 900, 69900.00, 'a_vista', 'em_manutencao', 'Licenciamento vencido — cenário de alerta.'),
  ('a0000000-0000-4000-8000-000000000004', 'Renault', 'Kwid', '1.0 Zen', 2021, 2022, 'Vermelho', 'ABC1234', '03219876546', '93YRBB000NJ100004', 'flex', '1.0', 97800,
   current_date + 150, current_date + 45, true, 'Bradesco Seguros (DEMO)', 'APL-0004', current_date + 180, current_date - 1100, 52000.00, 'consorcio', 'disponivel', null),
  ('a0000000-0000-4000-8000-000000000005', 'Toyota', 'Corolla', '2.0 XEi Hybrid', 2024, 2025, 'Preto', 'VET5G55', '07894561232', '9BRBZ3BE0R0100005', 'hibrido', '1.8 Híbrido', 12400,
   current_date + 320, current_date + 100, true, 'Porto Seguro (DEMO)', 'APL-0005', current_date + 330, current_date - 120, 164990.00, 'financiado', 'disponivel', null);
