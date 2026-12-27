import 'server-only'
import { resendConfigured } from '@/lib/integrations/resend'

/** Segredo do agendador para o processador de e-mails; usa o da cobrança ou da mensageria se não houver um próprio. */
export function emailCronSecret(): string | null {
  const secret = process.env.EMAIL_CRON_SECRET?.trim() || process.env.BILLING_CRON_SECRET?.trim() || process.env.MESSAGING_CRON_SECRET?.trim() || ''
  return secret.length >= 32 ? secret : null
}

export function emailStatus() {
  return { configured: resendConfigured(), scheduler: emailCronSecret() !== null }
}
