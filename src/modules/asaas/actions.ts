'use server'

import { createHash, randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { AsaasClient, AsaasError, asaasConfigFor, asaasEnvironmentOf, type AsaasEnvironment } from '@/lib/integrations/asaas'
import { pixLinkBase } from '@/lib/integrations/whatsapp/template-components'
import { asaasConnectSchema } from '@/schemas/asaas'
import { z } from 'zod'
import { ensureReceivableCharge, TENANT_WEBHOOK_EVENTS, tenantAsaas, tenantWebhookPath } from './service'
import type { ReceivablePix } from './queries'

function refresh() {
  revalidatePath('/configuracoes/asaas')
  revalidatePath('/mensagens/cobranca')
}

function asaasMessage(e: unknown): string {
  if (e instanceof AsaasError) return e.status === 401 ? 'O Asaas recusou a chave: confira se ela foi copiada inteira e está ativa.' : `O Asaas recusou: ${e.message}`
  return 'Não foi possível falar com o Asaas agora. Tente de novo em instantes.'
}

/** Testa a chave na conta (produção ou sandbox pelo prefixo; sem prefixo, tenta os dois). */
async function probe(apiKey: string): Promise<{ client: AsaasClient; environment: AsaasEnvironment; account: Awaited<ReturnType<AsaasClient['myAccount']>> }> {
  const known = apiKey.startsWith('$aact_prod_') || apiKey.startsWith('$aact_hmlg_')
  const order: AsaasEnvironment[] = known ? [asaasEnvironmentOf(apiKey)] : ['producao', 'sandbox']
  let last: unknown = null
  for (const environment of order) {
    const client = new AsaasClient(asaasConfigFor(apiKey, environment))
    try {
      return { client, environment, account: await client.myAccount() }
    } catch (e) {
      last = e
      if (!(e instanceof AsaasError && e.status === 401)) break
    }
  }
  throw last
}

/**
 * Conecta a conta do Asaas da locadora: testa a chave, cadastra o webhook de baixa automática
 * na conta (token aleatório; o banco guarda só o SHA-256) e grava a chave no Vault.
 */
export async function connectAsaasAction(input: unknown): Promise<ActionResult> {
  const profile = await requirePermission('settings.company')
  const parsed = asaasConnectSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const apiKey = parsed.data.api_key

  let found: Awaited<ReturnType<typeof probe>>
  try {
    found = await probe(apiKey)
  } catch (e) {
    return { ok: false, error: asaasMessage(e), fieldErrors: { api_key: [asaasMessage(e)] } }
  }
  const pixKeys = await found.client.activePixKeys().catch(() => 0)

  // Conta anterior (reconexão): remove o webhook antigo, com a chave antiga.
  const admin = createAdminClient()
  const { data: previous } = await admin.from('tenant_asaas_accounts').select('webhook_id').eq('tenant_id', profile.tenant_id).maybeSingle()
  if (previous?.webhook_id) {
    const old = await tenantAsaas(admin, profile.tenant_id)
    await old?.client.deleteWebhook(previous.webhook_id).catch(() => undefined)
  }

  const token = randomBytes(32).toString('hex')
  let webhookId: string
  try {
    webhookId = (await found.client.createWebhook({
      name: 'Rodatrampo — baixa automática das parcelas',
      url: `${pixLinkBase()}${tenantWebhookPath(profile.tenant_id)}`,
      email: profile.email,
      authToken: token,
      events: TENANT_WEBHOOK_EVENTS,
    })).id
  } catch (e) {
    return { ok: false, error: `Chave válida, mas não foi possível cadastrar o aviso de pagamentos (webhook). ${asaasMessage(e)}` }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('asaas_account_connect', {
    p_api_key: apiKey,
    p_environment: found.environment,
    p_account_name: found.account.name ?? '',
    p_account_document: found.account.cpfCnpj ?? '',
    p_wallet_id: found.account.walletId ?? '',
    p_webhook_id: webhookId,
    p_webhook_token_hash: createHash('sha256').update(token).digest('hex'),
    p_pix_key_ok: pixKeys > 0,
  })
  if (error) {
    await found.client.deleteWebhook(webhookId).catch(() => undefined)
    return dbError(error, 'Não foi possível salvar a conexão com o Asaas.')
  }
  refresh()
  const env = found.environment === 'sandbox' ? ' (sandbox: pagamentos de teste)' : ''
  const warn = pixKeys > 0 ? '' : ' Atenção: a conta não tem chave Pix ativa no Asaas; cadastre uma lá para o Pix das cobranças funcionar.'
  return { ok: true, message: `Asaas conectado: ${found.account.name ?? 'conta'}${env}.${warn}` }
}

/** Desconecta: cancela no Asaas as cobranças pendentes, remove o webhook e apaga a chave do Vault. */
export async function disconnectAsaasAction(): Promise<ActionResult> {
  const profile = await requirePermission('settings.company')
  const admin = createAdminClient()
  const asaas = await tenantAsaas(admin, profile.tenant_id)
  if (asaas) {
    const { data: pending } = await admin.from('receivable_charges').select('id, external_id')
      .eq('tenant_id', profile.tenant_id).eq('status', 'pendente').eq('environment', asaas.environment)
    let failed = 0
    for (const c of pending ?? []) {
      try {
        if (c.external_id) await asaas.client.deletePayment(c.external_id)
        await admin.from('receivable_charges').update({ status: 'cancelada', note: 'Cancelada ao desconectar o Asaas.' }).eq('id', c.id)
      } catch (e) {
        if (e instanceof AsaasError && e.status === 404) {
          await admin.from('receivable_charges').update({ status: 'cancelada' }).eq('id', c.id)
        } else failed++
      }
    }
    if (failed) {
      return { ok: false, error: `Não foi possível cancelar ${failed} cobrança(s) pendente(s) no Asaas. Tente de novo ou cancele-as no painel do Asaas antes de desconectar.` }
    }
    const { data: account } = await admin.from('tenant_asaas_accounts').select('webhook_id').eq('tenant_id', profile.tenant_id).maybeSingle()
    if (account?.webhook_id) await asaas.client.deleteWebhook(account.webhook_id).catch(() => undefined)
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc('asaas_account_disconnect')
  if (error) return dbError(error, 'Não foi possível desconectar o Asaas.')
  refresh()
  return { ok: true, message: 'Asaas desconectado. As próximas mensagens usam o Pix da chave cadastrada em Dados da empresa.' }
}

/**
 * Botão "Gerar Pix do Asaas" da parcela: cria (ou atualiza) a cobrança Pix da parcela no Asaas da
 * locadora com o valor calculado pelo banco para hoje, e devolve o copia e cola para enviar por fora.
 */
export async function generateReceivablePixAction(receivableId: string): Promise<ActionResult<ReceivablePix>> {
  await requirePermission('finance.manage')
  if (!z.uuid().safeParse(receivableId).success) return { ok: false, error: 'Parcela inválida.' }
  const supabase = await createClient()
  const { data: quotes, error } = await supabase.rpc('receivable_asaas_quote', { p_receivable: receivableId })
  if (error) return dbError(error, 'Não foi possível calcular o valor da cobrança.')
  const quote = quotes?.[0]
  if (!quote) return { ok: false, error: 'Parcela não encontrada.' }

  const admin = createAdminClient()
  const asaas = await tenantAsaas(admin, quote.tenant_id)
  if (!asaas) return { ok: false, error: 'Conecte o Asaas em Configurações > Recebimentos pelo Asaas.' }
  try {
    const charge = await ensureReceivableCharge(admin, quote.tenant_id, asaas, {
      receivableId, value: Number(quote.amount), dueDate: quote.charge_due,
    })
    const { data: row } = await admin.from('receivable_charges')
      .select('value, due_date, invoice_url, pix_expires_at').eq('id', charge.id).single()
    revalidatePath(`/financeiro/parcelas/${receivableId}`)
    revalidatePath('/configuracoes/asaas')
    return {
      ok: true,
      message: 'Pix do Asaas pronto para enviar ao motorista.',
      data: {
        payload: charge.payload,
        value: Number(row?.value ?? quote.amount),
        dueDate: row?.due_date ?? quote.charge_due,
        invoiceUrl: row?.invoice_url ?? null,
        expiresAt: row?.pix_expires_at ?? null,
      },
    }
  } catch (e) {
    console.error('[asaas-locadora] pix da parcela', e instanceof Error ? e.message : e)
    if (e instanceof AsaasError) return { ok: false, error: asaasMessage(e) }
    return { ok: false, error: e instanceof Error ? e.message : 'Não foi possível gerar o Pix no Asaas.' }
  }
}
