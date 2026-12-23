import 'server-only'
import { MetaCloudWhatsapp, type MetaCloudConfig } from './meta-cloud'
import { MetaTemplates } from './meta-templates'
import type { WhatsappProvider, WhatsappStatus, WhatsappTemplateStore } from './types'
import { VONAGE_MESSAGES_URL, VONAGE_SANDBOX_URL, VonageWhatsapp } from './vonage'
import { VonageAuth, type VonageCredentials } from './vonage-auth'
import { VonageTemplates } from './vonage-templates'

export * from './types'
export type { MetaTemplate } from './meta-templates'

export const WHATSAPP_PROVIDERS = { meta_cloud: 'WhatsApp Business Cloud API (Meta)', vonage: 'WhatsApp Business (Vonage)' } as const
type ProviderId = keyof typeof WHATSAPP_PROVIDERS

const env = (name: string) => process.env[name]?.trim() || ''

/** Credenciais da Vonage: JWT da aplicação (preferido) ou API key + secret. */
function vonageCredentials(): VonageCredentials | null {
  const applicationId = env('VONAGE_APPLICATION_ID')
  const privateKey = env('VONAGE_PRIVATE_KEY')
  if (applicationId && privateKey) return { kind: 'jwt', applicationId, privateKey }
  const apiKey = env('VONAGE_API_KEY')
  const apiSecret = env('VONAGE_API_SECRET')
  if (apiKey && apiSecret) return { kind: 'basic', apiKey, apiSecret }
  return null
}

/** Endereço da Messages API: produção (padrão) ou sandbox da Vonage; qualquer outro é recusado. */
function vonageMessagesUrl(): string | null {
  const url = env('VONAGE_MESSAGES_API_URL') || VONAGE_MESSAGES_URL
  if (url === VONAGE_MESSAGES_URL || url === VONAGE_SANDBOX_URL) return url
  return /^https:\/\/api(-(eu|us|ap))?\.nexmo\.com\/v1\/messages$/.test(url) ? url : null
}

type Config =
  | { provider: string; missing: string[]; build?: undefined }
  | { provider: ProviderId; missing: string[]; build: () => WhatsappProvider }

/**
 * Lê a configuração do provedor nas variáveis de ambiente (somente servidor).
 * Sem configuração completa não há provedor: a interface desabilita o envio — nunca simula.
 */
function readConfig(): Config {
  const provider = env('WHATSAPP_PROVIDER') || 'meta_cloud'
  const missing: string[] = []
  const templateName = env('WHATSAPP_CONTRACT_TEMPLATE') || null
  const templateLanguage = env('WHATSAPP_TEMPLATE_LANGUAGE') || 'pt_BR'

  if (provider === 'meta_cloud') {
    if (!env('WHATSAPP_ACCESS_TOKEN')) missing.push('WHATSAPP_ACCESS_TOKEN')
    if (!env('WHATSAPP_PHONE_NUMBER_ID')) missing.push('WHATSAPP_PHONE_NUMBER_ID')
    const config: MetaCloudConfig = {
      accessToken: env('WHATSAPP_ACCESS_TOKEN'),
      phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID'),
      apiVersion: env('WHATSAPP_API_VERSION') || 'v23.0',
      templateName,
      templateLanguage,
    }
    return { provider, missing, build: () => new MetaCloudWhatsapp(config) }
  }

  if (provider === 'vonage') {
    const credentials = vonageCredentials()
    const from = env('VONAGE_WHATSAPP_NUMBER').replace(/\D/g, '')
    const messagesUrl = vonageMessagesUrl()
    if (!credentials) missing.push('VONAGE_APPLICATION_ID e VONAGE_PRIVATE_KEY (ou VONAGE_API_KEY e VONAGE_API_SECRET)')
    if (from.length < 10) missing.push('VONAGE_WHATSAPP_NUMBER')
    if (!messagesUrl) missing.push('VONAGE_MESSAGES_API_URL válido (produção ou sandbox da Vonage)')
    return {
      provider,
      missing,
      build: () => new VonageWhatsapp({ auth: new VonageAuth(credentials!), from, messagesUrl: messagesUrl!, templateName, templateLanguage }),
    }
  }

  return { provider, missing: [`WHATSAPP_PROVIDER "${provider}" não suportado (use meta_cloud ou vonage)`] }
}

export function whatsappStatus(): WhatsappStatus {
  const c = readConfig()
  if (c.missing.length || !c.build) return { configured: false, provider: c.provider, missing: c.missing }
  return { configured: true, provider: c.provider, label: WHATSAPP_PROVIDERS[c.provider], usesTemplate: Boolean(env('WHATSAPP_CONTRACT_TEMPLATE')) }
}

export function getWhatsappProvider(): WhatsappProvider | null {
  const c = readConfig()
  if (c.missing.length || !c.build) return null
  return c.build()
}

/**
 * Consulta e cadastro de modelos na conta do WhatsApp Business (WABA).
 * Meta: token + WHATSAPP_BUSINESS_ACCOUNT_ID. Vonage: JWT da aplicação + VONAGE_WABA_ID.
 * Sem eles o sistema não confere os modelos.
 */
export function getMetaTemplates(): WhatsappTemplateStore | null {
  if ((env('WHATSAPP_PROVIDER') || 'meta_cloud') === 'vonage') {
    const credentials = vonageCredentials()
    const wabaId = env('VONAGE_WABA_ID')
    if (credentials?.kind !== 'jwt' || !/^\d+$/.test(wabaId)) return null
    return new VonageTemplates({ auth: new VonageAuth(credentials), wabaId })
  }
  const accessToken = env('WHATSAPP_ACCESS_TOKEN')
  const wabaId = env('WHATSAPP_BUSINESS_ACCOUNT_ID')
  if (!accessToken || !/^\d+$/.test(wabaId)) return null
  return new MetaTemplates({ accessToken, wabaId, apiVersion: env('WHATSAPP_API_VERSION') || 'v23.0' })
}

/**
 * Configuração do webhook da Meta (status de entrega e respostas dos motoristas).
 * WHATSAPP_APP_SECRET valida a assinatura X-Hub-Signature-256; WHATSAPP_WEBHOOK_VERIFY_TOKEN confirma a assinatura do webhook.
 */
export function whatsappWebhookConfig(): { appSecret: string; verifyToken: string } | null {
  const appSecret = env('WHATSAPP_APP_SECRET')
  const verifyToken = env('WHATSAPP_WEBHOOK_VERIFY_TOKEN')
  if (!appSecret || !verifyToken) return null
  return { appSecret, verifyToken }
}

/**
 * Webhook da Vonage (status e mensagens recebidas): o JWT de cada chamada é conferido com a
 * "signature secret" da conta. `number` filtra eventos de outros números da mesma conta.
 */
export function vonageWebhookConfig(): { signatureSecret: string; number: string | null } | null {
  const signatureSecret = env('VONAGE_SIGNATURE_SECRET')
  if (signatureSecret.length < 16) return null
  const number = env('VONAGE_WHATSAPP_NUMBER').replace(/\D/g, '')
  return { signatureSecret, number: number || null }
}

/** Segredo compartilhado com o agendador do banco (pg_cron + pg_net) para processar a fila. */
export function messagingCronSecret(): string | null {
  const s = env('MESSAGING_CRON_SECRET')
  return s.length >= 32 ? s : null
}
