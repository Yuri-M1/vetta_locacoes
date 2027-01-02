import { z } from 'zod'
import { isValidCpf, onlyDigits } from '@/lib/br/cpf'
import { isMobilePhone, toE164 } from '@/lib/br/phone'
import { LEAD_APP_EXPERIENCE, LEAD_APPS, type LeadApp, type LeadAppExperience } from '@/lib/labels'
import { intInRange, optionalText, requiredText } from './common'

/**
 * Cadastro do motorista interessado (formulário público do link "Cadastre-se" do anúncio).
 * Mesmos campos do modelo pedido (Conexxa Locações); as perguntas Sim/Não chegam como 'sim' | 'nao'.
 */

const yesNo = (label: string) =>
  z
    .string()
    .refine((v) => v === 'sim' || v === 'nao', `Responda: ${label}`)
    .transform((v) => v === 'sim')

const anyPhone = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Informe ${label}.`)
    .refine((v) => toE164(v) !== null, 'Telefone inválido. Use DDD + número.')
    .transform((v) => toE164(v) as string)

const address = (label: string) => requiredText(label, 300).refine((v) => v.length >= 8, 'Informe o endereço completo (rua, número, bairro e cidade).')

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const time = (label: string) => z.string().trim().refine((v) => HHMM.test(v), `Informe ${label} (HH:MM).`)

const APP_KEYS = Object.keys(LEAD_APPS) as [LeadApp, ...LeadApp[]]
const EXPERIENCE_KEYS = Object.keys(LEAD_APP_EXPERIENCE) as [LeadAppExperience, ...LeadAppExperience[]]

const baseLead = z.object({
  // Etapa 1: dados pessoais
  full_name: requiredText('o nome completo', 150).refine((v) => v.split(/\s+/).length >= 2 && v.length >= 5, 'Informe nome e sobrenome.'),
  rg: requiredText('o RG', 20).refine((v) => v.length >= 3, 'RG inválido.'),
  cpf: z.string().trim().refine(isValidCpf, 'CPF inválido.').transform(onlyDigits),
  whatsapp: z
    .string()
    .trim()
    .min(1, 'Informe o WhatsApp.')
    .refine(isMobilePhone, 'Informe um celular válido com DDD.')
    .transform((v) => toE164(v) as string),
  email: z.string().trim().toLowerCase().min(1, 'Informe o e-mail.').max(200, 'E-mail muito longo.').pipe(z.email('E-mail inválido.')),
  instagram: z
    .string()
    .trim()
    .transform((v) => v.replace(/^@+/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, ''))
    .refine((v) => v === '' || /^[A-Za-z0-9._]{1,30}$/.test(v), 'Use só o @ do perfil (letras, números, ponto e _).')
    .transform((v) => (v === '' ? null : v)),
  // Etapa 2: endereços
  home_address: address('o endereço de moradia'),
  parking_same_as_home: z.boolean(),
  // Obrigatório só quando o carro não dorme no endereço de moradia (regra abaixo).
  parking_address: z.string().trim().max(300, 'Máximo de 300 caracteres.'),
  // Etapa 3: rotina de trabalho
  km_per_day: intInRange('KMs por dia', 1, 2000),
  work_start: time('o início'),
  work_end: time('o fim'),
  apps: z.array(z.enum(APP_KEYS)).min(1, 'Marque ao menos uma opção.'),
  app_experience: z.string().refine((v): v is LeadAppExperience => (EXPERIENCE_KEYS as string[]).includes(v), 'Escolha uma opção.'),
  black_category: yesNo('categoria Black?'),
  private_rides: yesNo('faz particular?'),
  has_garage: yesNo('possui garagem?'),
  model_interest: requiredText('o modelo de interesse', 120),
  can_afford: yesNo('consegue arcar com o caução e o aluguel?'),
  other_occupation: yesNo('possui outra atividade profissional?'),
  other_occupation_detail: optionalText(200),
  ev_experience: yesNo('experiência com carro elétrico?'),
  // Etapa 4: contatos de referência
  ref1_name: requiredText('o nome do contato', 120),
  ref1_phone: anyPhone('o número do contato'),
  ref1_relation: optionalText(60),
  ref2_name: requiredText('o nome do contato', 120),
  ref2_phone: anyPhone('o número do contato'),
  ref2_relation: optionalText(60),
  // Etapa 5
  consent: z.boolean().refine((v) => v, 'É preciso autorizar o uso dos dados para a análise.'),
  // Campo invisível: robôs costumam preenchê-lo.
  website: z.string().max(0).optional(),
})

/** Regras entre campos (rodam assim que os campos envolvidos forem válidos, sem esperar o resto). */
function crossChecks<T extends z.ZodType<z.output<typeof baseLead>>>(schema: T): T {
  const clean = (fields: string[]) => ({
    when: (p: { issues: { path?: PropertyKey[] }[] }) => !p.issues.some((i) => fields.includes(String(i.path?.[0]))),
  })
  return schema
    .refine((v) => v.parking_same_as_home || v.parking_address.length >= 8, {
      message: 'Informe o endereço completo onde o carro vai dormir.',
      path: ['parking_address'],
      ...clean(['parking_same_as_home', 'parking_address']),
    })
    .refine((v) => !v.other_occupation || Boolean(v.other_occupation_detail), {
      message: 'Conte qual é a outra atividade.',
      path: ['other_occupation_detail'],
      ...clean(['other_occupation', 'other_occupation_detail']),
    })
    .refine((v) => v.ref1_phone !== v.ref2_phone, {
      message: 'Informe dois contatos diferentes.',
      path: ['ref2_phone'],
      ...clean(['ref1_phone', 'ref2_phone']),
    })
    .refine((v) => v.ref1_phone !== v.whatsapp && v.ref2_phone !== v.whatsapp, {
      message: 'O contato de referência precisa ser outra pessoa (não o seu número).',
      path: ['ref1_phone'],
      ...clean(['ref1_phone', 'ref2_phone', 'whatsapp']),
    })
}

/** Validação do servidor (os arquivos seguem à parte, por URL de envio assinada). */
export const driverLeadSchema = crossChecks(baseLead).transform((v) => ({
  ...v,
  parking_address: v.parking_same_as_home ? v.home_address : v.parking_address,
  other_occupation_detail: v.other_occupation ? v.other_occupation_detail : null,
}))

export type DriverLeadInput = z.input<typeof baseLead>
export type DriverLeadData = z.output<typeof driverLeadSchema>

// -----------------------------------------------------------------------------
// Arquivos (só no navegador)
// -----------------------------------------------------------------------------
export const LEAD_MAX_FILE_BYTES = 10 * 1024 * 1024
export const LEAD_FILE_LIMITS = { comprovante_residencia: 2, cnh: 2, prints_app: 6, selfie_documento: 1 } as const

const fileList = (min: number, max: number, minMessage: string) =>
  z
    .array(z.custom<File>((v) => typeof File !== 'undefined' && v instanceof File, 'Arquivo inválido.'))
    .min(min, minMessage)
    .max(max, `Envie no máximo ${max} ${max === 1 ? 'arquivo' : 'arquivos'}.`)

const leadFiles = {
  files_comprovante_residencia: fileList(1, LEAD_FILE_LIMITS.comprovante_residencia, 'Anexe o comprovante de residência.'),
  files_cnh: fileList(1, LEAD_FILE_LIMITS.cnh, 'Anexe a CNH (frente e verso ou a CNH digital em PDF).'),
  files_prints_app: fileList(0, LEAD_FILE_LIMITS.prints_app, ''),
  files_selfie_documento: fileList(0, LEAD_FILE_LIMITS.selfie_documento, ''),
}

/** Formulário do navegador: os campos + os arquivos escolhidos. */
export const driverLeadFormSchema = crossChecks(baseLead.extend(leadFiles))
export type DriverLeadFormInput = z.input<typeof driverLeadFormSchema>
export type DriverLeadFormData = z.output<typeof driverLeadFormSchema>

export const DRIVER_LEAD_STEPS = [
  { title: 'Dados pessoais', fields: ['full_name', 'rg', 'cpf', 'whatsapp', 'email', 'instagram'] },
  { title: 'Endereço', fields: ['home_address', 'parking_same_as_home', 'parking_address', 'files_comprovante_residencia'] },
  {
    title: 'Sua rotina',
    fields: ['km_per_day', 'work_start', 'work_end', 'apps', 'app_experience', 'black_category', 'private_rides', 'has_garage',
      'model_interest', 'can_afford', 'other_occupation', 'other_occupation_detail', 'ev_experience'],
  },
  { title: 'Referências', fields: ['ref1_name', 'ref1_phone', 'ref1_relation', 'ref2_name', 'ref2_phone', 'ref2_relation'] },
  { title: 'Documentos', fields: ['files_cnh', 'files_prints_app', 'files_selfie_documento', 'consent'] },
] as const satisfies readonly { title: string; fields: readonly (keyof DriverLeadFormInput)[] }[]

/** Arquivo anunciado pelo navegador antes do envio (o servidor devolve uma URL assinada para cada um). */
export const leadFileMetaSchema = z.object({
  kind: z.enum(['comprovante_residencia', 'cnh', 'prints_app', 'selfie_documento']),
  mime_type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  size_bytes: z.number().int().positive().max(LEAD_MAX_FILE_BYTES, 'Cada arquivo pode ter até 10 MB.'),
})
export const leadFilesMetaSchema = z
  .array(leadFileMetaSchema)
  .max(11)
  .refine((files) => Object.entries(LEAD_FILE_LIMITS).every(([k, max]) => files.filter((f) => f.kind === k).length <= max), 'Arquivos demais.')
  .refine((files) => files.some((f) => f.kind === 'cnh') && files.some((f) => f.kind === 'comprovante_residencia'), 'Anexe a CNH e o comprovante de residência.')
export type LeadFileMeta = z.infer<typeof leadFileMetaSchema>

/** Decisão da locadora. */
export const driverLeadDecisionSchema = z
  .object({
    approve: z.boolean(),
    note: z.string().trim().max(1000, 'Máximo de 1.000 caracteres.'),
  })
  .refine((v) => v.approve || v.note.length >= 5, { message: 'Explique ao motorista o motivo (ex.: quais documentos reenviar).', path: ['note'] })
