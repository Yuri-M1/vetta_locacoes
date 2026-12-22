import { z } from 'zod'
import { CONTRACT_KIND_KEYS, unknownPlaceholders } from '@/modules/contracts/template'

export const contractKindSchema = z.enum(CONTRACT_KIND_KEYS, 'Escolha o modelo de contrato.')

/** Título obrigatório no layout em cláusulas; opcional no layout em seções (preâmbulo). */
export const clauseSchema = z.object({
  title: z.string().trim().max(150, 'Título com até 150 caracteres.'),
  text: z.string().trim().min(2, 'Informe o texto da cláusula.').max(10000, 'Texto com até 10.000 caracteres.'),
})

export const templateSchema = z
  .object({
    layout: z.enum(['clausulas', 'secoes']).default('clausulas'),
    name: z.string().trim().min(3, 'Informe o nome do modelo.').max(120, 'Nome com até 120 caracteres.'),
    notes: z.string().trim().max(2000, 'Observações com até 2.000 caracteres.').transform((v) => v || null),
    clauses: z.array(clauseSchema).min(1, 'O modelo precisa de ao menos uma cláusula.').max(60, 'Até 60 cláusulas.'),
  })
  .superRefine((v, ctx) => {
    if (v.layout === 'clausulas') {
      v.clauses.forEach((c, i) => {
        if (c.title.length < 2) ctx.addIssue({ code: 'custom', path: ['clauses', i, 'title'], message: 'Informe o título da cláusula.' })
      })
    }
    const unknown = unknownPlaceholders(v.clauses)
    if (unknown.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['clauses'],
        message: `Campos desconhecidos no modelo: ${unknown.map((k) => `{{${k}}}`).join(', ')}. Use apenas os campos da lista.`,
      })
    }
  })

export type TemplateInput = z.input<typeof templateSchema>

export const DELIVERY_MEANS = {
  whatsapp_manual: 'WhatsApp (enviado pelo celular da empresa)',
  email: 'E-mail',
  presencial: 'Entregue em mãos (impresso)',
  outro: 'Outro meio',
} as const
export type DeliveryMean = keyof typeof DELIVERY_MEANS

export const manualDeliverySchema = z.object({
  mean: z.enum(Object.keys(DELIVERY_MEANS) as [DeliveryMean, ...DeliveryMean[]], 'Escolha como o contrato foi entregue.'),
  detail: z.string().trim().max(80, 'Até 80 caracteres.').optional().transform((v) => v || null),
})

export const signedSchema = z.object({
  versionId: z.uuid(),
  path: z.string().max(300),
  fileName: z.string().trim().max(255).nullable(),
  signedOn: z.iso.date('Informe a data da assinatura.'),
  confirmed: z.literal(true, 'Confirme que conferiu a assinatura no validador oficial.'),
  allowUnsigned: z.boolean().default(false),
})

export const cancelContractSchema = z.object({
  reason: z.string().trim().min(3, 'Informe o motivo do cancelamento.').max(500, 'Até 500 caracteres.'),
})
