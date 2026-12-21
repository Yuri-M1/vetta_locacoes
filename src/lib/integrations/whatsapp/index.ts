import 'server-only'
import { MetaCloudWhatsapp } from './meta-cloud'
import type { WhatsappProvider, WhatsappStatus } from './types'

export * from './types'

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
