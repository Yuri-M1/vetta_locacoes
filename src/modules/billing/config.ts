import 'server-only'
import { asaasConfig, asaasWebhookToken, type AsaasEnvironment } from '@/lib/integrations/asaas'

/** Segredo do agendador para o gerador de cobranças (mín. 32 caracteres); usa o da mensageria se não houver um próprio. */
export function billingCronSecret(): string | null {
  const secret = process.env.BILLING_CRON_SECRET?.trim() || process.env.MESSAGING_CRON_SECRET?.trim() || ''
  return secret.length >= 32 ? secret : null
}

export type BillingStatus = {
  /** Chave da API presente: dá para cadastrar clientes e gerar cobranças. */
  configured: boolean
  environment: AsaasEnvironment | null
  webhook: boolean
  scheduler: boolean
}

export function billingStatus(): BillingStatus {
  const config = asaasConfig()
  return {
    configured: config !== null,
    environment: config?.environment ?? null,
    webhook: asaasWebhookToken() !== null,
    scheduler: billingCronSecret() !== null,
  }
}
