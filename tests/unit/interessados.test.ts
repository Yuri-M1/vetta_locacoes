import { describe, expect, it } from 'vitest'
import { driverLeadDecisionSchema, driverLeadSchema, leadFilesMetaSchema } from '@/schemas/driver-leads'
import { consentText, isPublicCode, leadToDriverForm, sanitizeUtm, workHours, type DriverLeadRow } from '@/modules/driver-leads/format'
import { driverSignupHost, driverSignupUrl } from '@/modules/driver-leads/links'
import { leadConfirmationEmail, leadDecisionEmail, leadTenantNoticeEmail } from '@/modules/driver-leads/emails'
import { isPublicPath } from '@/lib/auth/routes'
import { driverSchema } from '@/schemas/drivers'

const valid = {
  full_name: 'João da Silva', rg: '12.345.678-9', cpf: '529.982.247-25', whatsapp: '(21) 99999-0025', email: ' Joao@Teste.COM ',
  instagram: '@joao.app', home_address: 'Rua das Flores, 100, Centro, Rio de Janeiro', parking_same_as_home: true, parking_address: '',
  km_per_day: '250', work_start: '06:00', work_end: '18:00', apps: ['uber', '99'], app_experience: '2-4', black_category: 'nao',
  private_rides: 'sim', has_garage: 'sim', model_interest: 'BYD Dolphin 2025', can_afford: 'sim', other_occupation: 'nao',
  other_occupation_detail: 'ignorado', ev_experience: 'nao',
  ref1_name: 'Maria Silva', ref1_phone: '(21) 98888-0001', ref1_relation: 'Mãe', ref2_name: 'Pedro Souza', ref2_phone: '(21) 3333-0002',
  ref2_relation: '', consent: true, website: '',
}

const issues = (input: unknown) => {
  const r = driverLeadSchema.safeParse(input)
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path.join('.'), i.message]))
}

describe('formulário do motorista interessado', () => {
  it('normaliza os dados do formulário', () => {
    const r = driverLeadSchema.parse(valid)
    expect(r.cpf).toBe('52998224725')
    expect(r.whatsapp).toBe('+5521999990025')
    expect(r.email).toBe('joao@teste.com')
    expect(r.instagram).toBe('joao.app')
    expect(r.parking_address).toBe(valid.home_address)
    expect(r.km_per_day).toBe(250)
    expect(r.black_category).toBe(false)
    expect(r.private_rides).toBe(true)
    expect(r.other_occupation_detail).toBeNull()
    expect(r.ref2_phone).toBe('+552133330002')
    expect(r.ref2_relation).toBeNull()
  })

  it('aceita o link do Instagram e recusa @ inválido', () => {
    expect(driverLeadSchema.parse({ ...valid, instagram: 'https://www.instagram.com/joao.app/' }).instagram).toBe('joao.app')
    expect(driverLeadSchema.parse({ ...valid, instagram: '' }).instagram).toBeNull()
    expect(issues({ ...valid, instagram: 'joão app' }).instagram).toBeDefined()
  })

  it('valida CPF, celular, horário, aplicativos e perguntas Sim/Não', () => {
    const e = issues({ ...valid, cpf: '111.111.111-11', whatsapp: '(21) 3333-0002', work_start: '25:00', apps: [], black_category: '' })
    expect(e.cpf).toBe('CPF inválido.')
    expect(e.whatsapp).toMatch(/celular/)
    expect(e.work_start).toMatch(/HH:MM/)
    expect(e.apps).toMatch(/ao menos uma/)
    expect(e.black_category).toMatch(/Black/)
  })

  it('endereço de pernoite diferente precisa ser preenchido', () => {
    expect(issues({ ...valid, parking_same_as_home: false, parking_address: '' }).parking_address).toBeDefined()
  })

  it('outra atividade exige a descrição, mesmo com outros campos ainda vazios', () => {
    expect(issues({ ...valid, other_occupation: 'sim', other_occupation_detail: '' }).other_occupation_detail).toMatch(/outra atividade/)
    // Etapa em andamento: a regra roda sem esperar as etapas seguintes.
    expect(issues({ ...valid, ref1_name: '', other_occupation: 'sim', other_occupation_detail: '' }).other_occupation_detail).toBeDefined()
    expect(driverLeadSchema.parse({ ...valid, other_occupation: 'sim', other_occupation_detail: 'Eletricista' }).other_occupation_detail).toBe('Eletricista')
  })

  it('referências precisam ser duas pessoas diferentes do motorista', () => {
    expect(issues({ ...valid, ref2_phone: valid.ref1_phone }).ref2_phone).toMatch(/diferentes/)
    expect(issues({ ...valid, ref1_phone: valid.whatsapp }).ref1_phone).toMatch(/outra pessoa/)
  })

  it('consentimento obrigatório e armadilha para robôs', () => {
    expect(issues({ ...valid, consent: false }).consent).toBeDefined()
    expect(issues({ ...valid, website: 'http://spam' }).website).toBeDefined()
  })

  it('arquivos: CNH e comprovante obrigatórios, limites por tipo e tamanho', () => {
    const f = (kind: string, size = 1000, mime = 'image/jpeg') => ({ kind, mime_type: mime, size_bytes: size })
    expect(leadFilesMetaSchema.safeParse([f('cnh'), f('comprovante_residencia', 5000, 'application/pdf')]).success).toBe(true)
    expect(leadFilesMetaSchema.safeParse([f('cnh')]).success).toBe(false)
    expect(leadFilesMetaSchema.safeParse([f('cnh'), f('comprovante_residencia'), ...Array(7).fill(f('prints_app'))]).success).toBe(false)
    expect(leadFilesMetaSchema.safeParse([f('cnh', 11 * 1024 * 1024), f('comprovante_residencia')]).success).toBe(false)
    expect(leadFilesMetaSchema.safeParse([f('cnh', 1000, 'image/gif'), f('comprovante_residencia')]).success).toBe(false)
  })

  it('decisão: reprovar exige motivo', () => {
    expect(driverLeadDecisionSchema.safeParse({ approve: true, note: '' }).success).toBe(true)
    expect(driverLeadDecisionSchema.safeParse({ approve: false, note: ' ok ' }).success).toBe(false)
    expect(driverLeadDecisionSchema.safeParse({ approve: false, note: 'Envie a CNH legível.' }).success).toBe(true)
  })
})

describe('link, origem e consentimento', () => {
  it('link público no subdomínio e rota sem sessão', () => {
    expect(driverSignupUrl('a1b2c3d4e5')).toBe('https://cadastromotorista.rodatrampo.com/a1b2c3d4e5')
    expect(driverSignupHost()).toBe('cadastromotorista.rodatrampo.com')
    expect(isPublicCode('a1b2c3d4e5')).toBe(true)
    expect(isPublicCode('../etc')).toBe(false)
    expect(isPublicCode('abc')).toBe(false)
    expect(isPublicPath('/cadastro-motorista/a1b2c3d4e5')).toBe(true)
    expect(isPublicPath('/motoristas/interessados')).toBe(false)
  })

  it('guarda só os parâmetros de origem conhecidos', () => {
    expect(sanitizeUtm({ utm_source: ' meta ', fbclid: 'x'.repeat(300), senha: '123', utm_medium: 7 })).toEqual({
      utm_source: 'meta', fbclid: 'x'.repeat(200),
    })
    expect(sanitizeUtm(null)).toEqual({})
  })

  it('texto do consentimento leva o nome da locadora', () => {
    expect(consentText('Conexxa Locações')).toMatch(/^Declaro que as informações são verdadeiras e autorizo a Conexxa Locações a tratar/)
    expect(workHours('06:00:00', '18:30:00')).toBe('06:00 às 18:30')
  })
})

const lead = {
  id: '00000000-0000-0000-0000-0000000000a1', full_name: 'João da Silva', cpf: '52998224725', rg: '123456789', email: 'joao@teste.com',
  whatsapp: '+5521999990025', instagram: 'joao.app', home_address: 'Rua das Flores, 100', parking_same_as_home: false,
  parking_address: 'Rua B, 20', apps: ['uber', 'particular', 'outro'], app_experience: '4+', vehicle_label: 'BYD Dolphin 2025',
  ref1_name: 'Maria', ref1_phone: '+5521988880001', ref1_relation: 'Mãe', ref2_name: 'Pedro', ref2_phone: '+552133330002', ref2_relation: null,
} as unknown as DriverLeadRow

describe('cadastrar como motorista', () => {
  it('pré-preenche o cadastro de motorista com os dados do interessado', () => {
    const f = leadToDriverForm(lead)
    expect(f.full_name).toBe('João da Silva')
    expect(f.cpf).toBe('529.982.247-25')
    expect(f.mobile_phone).toBe('(21) 99999-0025')
    expect(f.apps).toEqual(['uber', 'outros'])
    expect(f.experience_years).toBe('4')
    expect(f.status).toBe('em_analise')
    expect(f.notes).toContain('Pernoite do carro: Rua B, 20')
    expect(f.notes).toContain('Instagram: @joao.app')
    expect(f.birth_date).toBe('')
    expect(f.cnh_number).toBe('')
  })

  it('o que falta é justamente o que a locadora completa (nascimento e CNH)', () => {
    const r = driverSchema.safeParse(leadToDriverForm(lead))
    const fields = r.success ? [] : [...new Set(r.error.issues.map((i) => i.path[0]))]
    expect(fields.sort()).toEqual(['birth_date', 'cnh_expiry_date', 'cnh_number'])
  })
})

describe('e-mails do interessado', () => {
  const base = { leadId: lead.id, fullName: 'João <b>da</b> Silva', vehicleLabel: 'BYD Dolphin 2025', companyName: 'Conexxa Locações', companyWhatsapp: '+5561999990024' }

  it('confirmação ao motorista: em análise pela locadora, sem botão do sistema', () => {
    const e = leadConfirmationEmail({ ...base, submittedAt: '2027-01-01T15:00:00Z' })
    expect(e.subject).toBe('Cadastro recebido: BYD Dolphin 2025 | Conexxa Locações')
    expect(e.text).toContain('foi enviado à Conexxa Locações, que vai analisar')
    expect(e.text).toContain('(61) 99999-0024')
    expect(e.text).toContain('Você recebeu este e-mail porque se cadastrou')
    expect(e.text).not.toContain('administradores')
    expect(e.html).not.toContain('<b>da</b>')
    expect(e.html).not.toContain('Ou acesse')
  })

  it('aviso à locadora: link para a análise, sem dados sensíveis', () => {
    const e = leadTenantNoticeEmail({ ...base, fullName: 'João da Silva', submittedAt: '2027-01-01T15:00:00Z' })
    expect(e.subject).toBe('Novo motorista interessado: BYD Dolphin 2025')
    expect(e.html).toContain(`https://rodatrampo.com/motoristas/interessados/${lead.id}`)
    expect(e.text).not.toContain('529')
    expect(e.text).toContain('administradores de Conexxa Locações')
  })

  it('resultado: aprovado e reprovado com o motivo', () => {
    const ok = leadDecisionEmail({ ...base, approved: true })
    expect(ok.subject).toBe('Cadastro aprovado | Conexxa Locações')
    expect(ok.text).toContain('aprovou o seu cadastro para o BYD Dolphin 2025')
    const no = leadDecisionEmail({ ...base, approved: false, note: 'Envie a CNH <legível>.' })
    expect(no.subject).toBe('Resultado do seu cadastro | Conexxa Locações')
    expect(no.text).toContain('“Envie a CNH <legível>.”')
    expect(no.html).toContain('Envie a CNH &lt;legível&gt;.')
  })
})
