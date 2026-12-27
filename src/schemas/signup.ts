import { z } from 'zod'
import { emailSchema, passwordSchema } from '@/schemas/auth'

/** Cadastro de nova locadora (teste gratuito). */
export const signupSchema = z.object({
  company_name: z.string().trim().min(2, 'Informe o nome da locadora.').max(120, 'Use até 120 caracteres.'),
  full_name: z.string().trim().min(2, 'Informe seu nome.').max(120, 'Use até 120 caracteres.'),
  email: emailSchema,
  password: passwordSchema,
  accept_terms: z.boolean().refine((v) => v, 'É preciso aceitar os termos de uso e a política de privacidade.'),
  // Campo invisível: robôs costumam preenchê-lo.
  website: z.string().max(0).optional(),
})
export type SignupInput = z.infer<typeof signupSchema>
