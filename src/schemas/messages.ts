import { z } from 'zod'
import { localDateTimeToISO } from '@/schemas/inspections'
import { MESSAGE_VARIABLE_KEYS, templateBodyProblem } from '@/modules/messages/variables'

export const AUDIENCES = ['motoristas', 'ativos', 'locacao_ativa', 'parcela_vencida'] as const
export const RECURRENCES = ['unica', 'diaria', 'semanal', 'mensal'] as const

/** Cópia local de um modelo aprovado no WhatsApp Manager: nome e texto precisam ser idênticos aos da Meta. */
export const messageTemplateSchema = z
  .object({
    label: z.string().trim().min(3, 'Informe um nome para identificar o modelo.').max(80, 'Nome com até 80 caracteres.'),
    meta_name: z
      .string()
      .trim()
      .min(1, 'Informe o nome do modelo na Meta.')
      .max(512, 'Nome com até 512 caracteres.')
      .regex(/^[a-z0-9_]+$/, 'Use só letras minúsculas, números e _ (igual ao WhatsApp Manager).'),
    language: z.string().trim().regex(/^[a-z]{2}(_[A-Z]{2})?$/, 'Idioma inválido (ex.: pt_BR).').default('pt_BR'),
    category: z.enum(['utilidade', 'marketing'], 'Escolha a categoria.'),
    body: z.string().trim().min(1, 'Informe o texto do modelo.').max(1024, 'Texto com até 1.024 caracteres.'),
    variables: z.array(z.enum(MESSAGE_VARIABLE_KEYS, 'Escolha a origem da variável.')).max(20, 'Até 20 variáveis.'),
    active: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    const problem = templateBodyProblem(v.body, v.variables)
    if (problem) ctx.addIssue({ code: 'custom', path: ['body'], message: problem })
    // Regra da Meta: o texto do modelo não pode começar nem terminar com uma variável.
    else if (/^\{\{|\}\}$/.test(v.body.trim())) {
      ctx.addIssue({ code: 'custom', path: ['body'], message: 'A Meta não aceita texto que comece ou termine com uma variável: acrescente uma frase antes ou depois.' })
    }
  })

export type MessageTemplateInput = z.input<typeof messageTemplateSchema>

export const dispatchSchema = z
  .object({
    title: z.string().trim().min(3, 'Informe um título para o disparo.').max(120, 'Título com até 120 caracteres.'),
    template_id: z.uuid('Escolha o modelo de mensagem.'),
    values: z.record(z.string().regex(/^\d+$/), z.string().trim().max(500, 'Texto com até 500 caracteres.')).default({}),
    audience: z.enum(AUDIENCES, 'Escolha os destinatários.'),
    driver_ids: z.array(z.uuid()).max(500, 'Até 500 motoristas por disparo.').default([]),
    when: z.enum(['agora', 'agendar']),
    recurrence: z.enum(RECURRENCES).default('unica'),
    starts_at: z.string().default(''),
    until: z
      .string()
      .default('')
      .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Data inválida.'),
  })
  .transform((v, ctx) => {
    if (v.audience === 'motoristas' && v.driver_ids.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['driver_ids'], message: 'Escolha ao menos um motorista.' })
    }
    let startsAt = new Date().toISOString()
    let recurrence = v.recurrence
    let until: string | null = null
    if (v.when === 'agendar') {
      const iso = localDateTimeToISO(v.starts_at)
      if (!iso) ctx.addIssue({ code: 'custom', path: ['starts_at'], message: 'Informe data e hora válidas.' })
      else if (Date.parse(iso) < Date.now() - 5 * 60 * 1000) {
        ctx.addIssue({ code: 'custom', path: ['starts_at'], message: 'A data e a hora do envio não podem estar no passado.' })
      } else startsAt = iso
      if (recurrence !== 'unica' && v.until) {
        if (v.until < v.starts_at.slice(0, 10)) {
          ctx.addIssue({ code: 'custom', path: ['until'], message: 'A data final da repetição deve ser depois do primeiro envio.' })
        }
        until = v.until
      }
    } else {
      recurrence = 'unica'
    }
    return {
      title: v.title,
      template_id: v.template_id,
      values: v.values,
      audience: v.audience,
      driver_ids: v.audience === 'motoristas' ? [...new Set(v.driver_ids)] : [],
      sendNow: v.when === 'agora',
      recurrence,
      starts_at: startsAt,
      until,
    }
  })

export type DispatchInput = z.input<typeof dispatchSchema>

/** Cobrança automática de parcela vencida (Mensagens > Cobrança automática). */
export const automationSchema = z.object({
  template_id: z.uuid('Escolha o modelo de mensagem.'),
  hours_after: z.coerce
    .number('Informe as horas.')
    .int('Use horas inteiras.')
    .min(0, 'Informe de 0 a 720 horas.')
    .max(720, 'Informe de 0 a 720 horas.'),
  active: z.boolean().default(false),
})

export type AutomationInput = z.input<typeof automationSchema>

export const textMessageSchema = z.object({
  body: z.string().trim().min(1, 'Escreva a mensagem.').max(4096, 'Mensagem com até 4.096 caracteres.'),
})
