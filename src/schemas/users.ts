import { z } from 'zod'
import { emailSchema, passwordSchema } from './auth'
import { optionalPhone } from './common'

export const appRoleSchema = z.enum(['admin', 'gerente', 'operador'], { message: 'Selecione um papel.' })

const fullName = z.string().trim().min(2, 'Informe o nome completo.').max(120, 'Máximo de 120 caracteres.')

export const createUserSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('invite'), full_name: fullName, email: emailSchema, role: appRoleSchema }),
  z.object({ mode: z.literal('password'), full_name: fullName, email: emailSchema, role: appRoleSchema, password: passwordSchema }),
])
export type CreateUserInput = z.input<typeof createUserSchema>

export const updateOwnProfileSchema = z.object({
  full_name: fullName,
  phone: optionalPhone,
})
export type UpdateOwnProfileInput = z.input<typeof updateOwnProfileSchema>
