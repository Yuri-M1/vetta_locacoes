import { z } from 'zod'

/** Chave da API do Asaas (Integrações > Chaves de API no painel do Asaas). */
export const asaasConnectSchema = z.object({
  api_key: z.string().trim()
    .min(1, 'Cole a chave da API do Asaas.')
    .regex(/^\$aact_[A-Za-z0-9_$:.=+/-]{20,400}$/, 'Cole a chave completa, que começa com $aact_.'),
})
export type AsaasConnectInput = z.infer<typeof asaasConnectSchema>
