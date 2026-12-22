import { describe, expect, it } from 'vitest'
import { companySettingsSchema, type CompanySettingsInput } from '@/schemas/company'

const base: CompanySettingsInput = {
  person_type: 'pj', cpf: '', rg: '', rg_issuer: '', nationality: '', marital_status: '', profession: '',
  legal_rep_name: '', legal_rep_cpf: '',
  legal_name: 'Vetta Global Ltda', trade_name: '', cnpj: '11.222.333/0001-81', state_registration: '', municipal_registration: '',
  email: '', phone: '', whatsapp: '', website: '', address_zip: '', address_street: '', address_number: '', address_complement: '',
  address_district: '', address_city: '', address_state: '', bank_name: '', bank_code: '', bank_agency: '', bank_account: '',
  bank_account_type: '', bank_holder_name: '', bank_holder_document: '', pix_key_type: '', pix_key: '',
  late_fee_percent: '2,00', monthly_interest_percent: '1', grace_days: '0', contract_jurisdiction: '', expiry_alert_days: '30',
}

describe('schema de dados da empresa', () => {
  it('representante legal: nome e CPF juntos, CPF válido', () => {
    expect(companySettingsSchema.safeParse({ ...base, legal_rep_name: 'Roberta Martins' }).success).toBe(false)
    expect(companySettingsSchema.safeParse({ ...base, legal_rep_name: 'Roberta Martins', legal_rep_cpf: '111.111.111-11' }).success).toBe(false)
    const r = companySettingsSchema.parse({ ...base, legal_rep_name: ' Roberta Martins ', legal_rep_cpf: '390.533.447-05' })
    expect(r.legal_rep_name).toBe('Roberta Martins')
    expect(r.legal_rep_cpf).toBe('39053344705')
  })

  it('normaliza valores para o banco', () => {
    const r = companySettingsSchema.parse({ ...base, phone: '(11) 98765-4321', address_zip: '01310-100', address_state: 'sp' })
    expect(r.cnpj).toBe('11222333000181')
    expect(r.phone).toBe('+5511987654321')
    expect(r.address_zip).toBe('01310100')
    expect(r.address_state).toBe('SP')
    expect(r.trade_name).toBeNull()
    expect(r.late_fee_percent).toBe(2)
    expect(r.grace_days).toBe(0)
  })
  it('aceita CNPJ alfanumérico', () => {
    expect(companySettingsSchema.parse({ ...base, cnpj: '12.ABC.345/01DE-35' }).cnpj).toBe('12ABC34501DE35')
  })
  it('rejeita CNPJ inválido e percentuais fora da faixa', () => {
    expect(companySettingsSchema.safeParse({ ...base, cnpj: '11.222.333/0001-82' }).success).toBe(false)
    expect(companySettingsSchema.safeParse({ ...base, late_fee_percent: '150' }).success).toBe(false)
    expect(companySettingsSchema.safeParse({ ...base, grace_days: '31' }).success).toBe(false)
    expect(companySettingsSchema.safeParse({ ...base, expiry_alert_days: '0' }).success).toBe(false)
    expect(companySettingsSchema.safeParse({ ...base, expiry_alert_days: '121' }).success).toBe(false)
  })
  it('locador pessoa física exige CPF; pessoa jurídica exige CNPJ', () => {
    const pf = companySettingsSchema.safeParse({ ...base, person_type: 'pf', cnpj: '', cpf: '529.982.247-25', marital_status: 'casado' })
    expect(pf.success).toBe(true)
    if (pf.success) {
      expect(pf.data.cpf).toBe('52998224725')
      expect(pf.data.cnpj).toBeNull()
      expect(pf.data.marital_status).toBe('casado')
    }
    expect(companySettingsSchema.safeParse({ ...base, person_type: 'pf', cnpj: '', cpf: '' }).success).toBe(false)
    expect(companySettingsSchema.safeParse({ ...base, person_type: 'pf', cpf: '123.456.789-00' }).success).toBe(false)
    expect(companySettingsSchema.safeParse({ ...base, cnpj: '' }).success).toBe(false)
  })
  it('exige tipo e chave Pix juntos', () => {
    const r = companySettingsSchema.safeParse({ ...base, pix_key: 'financeiro@vetta.com.br' })
    expect(r.success).toBe(false)
    expect(companySettingsSchema.safeParse({ ...base, pix_key_type: 'email', pix_key: 'financeiro@vetta.com.br' }).success).toBe(true)
  })
})
