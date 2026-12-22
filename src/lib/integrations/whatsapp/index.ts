import 'server-only'
import { MetaCloudWhatsapp } from './meta-cloud'
import { MetaTemplates } from './meta-templates'
import type { WhatsappProvider, WhatsappStatus } from './types'

export * from './types'
export type { MetaTemplate } from './meta-templates'

/**
 * Lê a configuração do provedor nas variáveis de ambiente (somente servidor).
 * Sem configuração completa não há provedor: a interface desabilita o envio — nunca simula.
 */
function readConfig() {
  const env = process.env
  const provider = (env.WHATSAPP_PROVIDER || 'meta_cloud').trim()
  const missing: string[] = []
  if (provider !== 'meta_cloud') return { provider, missing: [`WHATSAPP_PROVIDER "${provider}" não suportado (use meta_cloud)`] }
  if (!env.WHATSAPP_ACCESS_TOKEN?.trim()) missing.push('WHATSAPP_ACCESS_TOKEN')
  if (!env.WHATSAPP_PHONE_NUMBER_ID?.trim()) missing.push('WHATSAPP_PHONE_NUMBER_ID')
  return {
    provider,
    missing,
    config: {
      accessToken: env.WHATSAPP_ACCESS_TOKEN?.trim() ?? '',
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID?.trim() ?? '',
      apiVersion: env.WHATSAPP_API_VERSION?.trim() || 'v23.0',
      templateName: env.WHATSAPP_CONTRACT_TEMPLATE?.trim() || null,
      templateLanguage: env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || 'pt_BR',
    },
  }
}

export function whatsappStatus(): WhatsappStatus {
  const c = readConfig()
  if (c.missing.length || !c.config) return { configured: false, provider: c.provider, missing: c.missing }
  return { configured: true, provider: c.provider, label: 'WhatsApp Business Cloud API (Meta)', usesTemplate: Boolean(c.config.templateName) }
}

export function getWhatsappProvider(): WhatsappProvider | null {
  const c = readConfig()
  if (c.missing.length || !c.config) return null
  return new MetaCloudWhatsapp(c.config)
}

/**
 * Consulta e cadastro de modelos na conta do WhatsApp Business (WABA). Precisa do token e de
 * WHATSAPP_BUSINESS_ACCOUNT_ID; sem eles o sistema não confere os modelos com a Meta.
 */
export function getMetaTemplates(): MetaTemplates | null {
  const env = process.env
  const accessToken = env.WHATSAPP_ACCESS_TOKEN?.trim()
  const wabaId = env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim()
  if (!accessToken || !wabaId || !/^\d+$/.test(wabaId)) return null
  return new MetaTemplates({ accessToken, wabaId, apiVersion: env.WHATSAPP_API_VERSION?.trim() || 'v23.0' })
}

/**
 * Configuração do webhook da Meta (status de entrega e respostas dos motoristas).
 * WHATSAPP_APP_SECRET valida a assinatura X-Hub-Signature-256; WHATSAPP_WEBHOOK_VERIFY_TOKEN confirma a assinatura do webhook.
 */
export function whatsappWebhookConfig(): { appSecret: string; verifyToken: string } | null {
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim()
  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim()
  if (!appSecret || !verifyToken) return null
  return { appSecret, verifyToken }
}

/** Segredo compartilhado com o agendador do banco (pg_cron + pg_net) para processar a fila. */
export function messagingCronSecret(): string | null {
  const s = process.env.MESSAGING_CRON_SECRET?.trim()
  return s && s.length >= 32 ? s : null
}
