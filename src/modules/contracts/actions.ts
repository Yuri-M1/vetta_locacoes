'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/session'
import { dbError, validationError, type ActionResult } from '@/lib/actions'
import { toE164, formatPhone } from '@/lib/br/phone'
import { formatRentalNumber } from '@/lib/rentals'
import { getWhatsappProvider, WhatsappError } from '@/lib/integrations/whatsapp'
import { signingInstructions } from '@/lib/integrations/signature'
import { cancelContractSchema, contractKindSchema, DELIVERY_MEANS, manualDeliverySchema, signedSchema, templateSchema } from '@/schemas/contracts'
import { generateContract, removeContractObjects, sha256Hex, CONTRACTS_BUCKET, type Supa } from './service'
import { hasDigitalSignature, isPdf } from './pdf-inspect'
import { formatContractNumber } from './template'

const uuid = z.uuid()
const MAX_PDF = 20 * 1024 * 1024

function refresh() {
  revalidatePath('/', 'layout')
}

/** Gera o contrato com o modelo escolhido (locação ou locação + compra), gravando a escolha na locação. */
export async function generateContractAction(rentalId: string, kind?: unknown): Promise<ActionResult<{ versionId: string }>> {
  await requirePermission('contracts.manage')
  if (!uuid.safeParse(rentalId).success) return { ok: false, error: 'Locação inválida.' }
  const supabase = await createClient()
  if (kind !== undefined) {
    const parsed = contractKindSchema.safeParse(kind)
    if (!parsed.success) return { ok: false, error: 'Escolha o modelo de contrato.' }
    const { error } = await supabase.from('rentals').update({ contract_kind: parsed.data }).eq('id', rentalId).neq('contract_kind', parsed.data)
    if (error) return dbError(error, 'Não foi possível alterar o modelo de contrato da locação.')
  }
  const result = await generateContract(supabase, rentalId)
  if (result.ok) refresh()
  return result
}

/** Versão atual com o necessário para envio/assinatura (null se não for a atual). */
async function loadVersion(supabase: Supa, versionId: string) {
  const { data } = await supabase
    .from('contract_versions')
    .select(`id, version, status, generated_at,
      contract:contracts!contract_versions_contract_id_fkey(id, number, rental_id, current_version_id,
        driver:drivers(full_name, whatsapp, mobile_phone)),
      documents:contract_documents(kind, storage_path, sha256, file_name)`)
    .eq('id', versionId)
    .maybeSingle()
  if (!data?.contract || data.contract.current_version_id !== data.id) return null
  return data
}

/** Baixa o original do Storage e confere o SHA-256 com o registrado na geração. */
/** Validade do link temporário do PDF para provedores que baixam o arquivo (Vonage). */
const FILE_LINK_TTL_S = 30 * 60

async function originalBytes(supabase: Supa, doc: { storage_path: string; sha256: string }): Promise<Uint8Array | null> {
  const { data: blob, error } = await supabase.storage.from(CONTRACTS_BUCKET).download(doc.storage_path)
  if (error || !blob) return null
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return sha256Hex(bytes) === doc.sha256 ? bytes : null
}

export async function sendContractWhatsappAction(versionId: string): Promise<ActionResult> {
  await requirePermission('contracts.manage')
  if (!uuid.safeParse(versionId).success) return { ok: false, error: 'Contrato inválido.' }
  const provider = getWhatsappProvider()
  if (!provider) {
    return { ok: false, error: 'A integração com o WhatsApp não está configurada. Use "Registrar entrega manual" ou configure o provedor.' }
  }

  const supabase = await createClient()
  const v = await loadVersion(supabase, versionId)
  if (!v) return { ok: false, error: 'Esta não é a versão atual do contrato. Atualize a página.' }
  if (!['gerado', 'enviado_whatsapp', 'aguardando_assinatura'].includes(v.status)) {
    return { ok: false, error: 'Só um contrato ainda não assinado pode ser enviado.' }
  }
  const driver = v.contract!.driver
  const to = toE164(driver?.whatsapp ?? driver?.mobile_phone ?? '')
  if (!to) return { ok: false, error: 'O motorista não tem WhatsApp ou celular válido no cadastro.' }

  const doc = v.documents.find((d) => d.kind === 'original')
  const bytes = doc ? await originalBytes(supabase, doc) : null
  if (!doc || !bytes) return { ok: false, error: 'O arquivo do contrato não confere com o registro (integridade). Gere uma nova versão.' }

  const { data: company } = await supabase.from('company_settings').select('trade_name, legal_name').eq('id', 1).maybeSingle()
  const companyName = company?.trade_name || company?.legal_name || 'locadora'
  const number = formatContractNumber(v.contract!.number)
  const firstName = (driver?.full_name ?? '').trim().split(/\s+/)[0] || 'motorista'
  const caption = [
    `Olá, ${firstName}! Segue o contrato ${number} (versão ${v.version}) da sua locação ${formatRentalNumber(v.contract!.number)} com a ${companyName}.`,
    '',
    'Como assinar:',
    ...signingInstructions().map((s, i) => `${i + 1}. ${s}`),
  ].join('\n')

  // A Vonage baixa o PDF de um endereço: link assinado do armazenamento privado, válido por 30 minutos.
  let fileUrl: string | undefined
  if (provider.needsFileUrl) {
    const { data: signed, error: signError } = await supabase.storage.from(CONTRACTS_BUCKET).createSignedUrl(doc.storage_path, FILE_LINK_TTL_S)
    if (signError || !signed?.signedUrl) return { ok: false, error: 'Não foi possível preparar o arquivo do contrato para envio. Tente novamente.' }
    fileUrl = signed.signedUrl
  }

  try {
    const sent = await provider.sendDocument({
      to,
      file: bytes,
      fileName: doc.file_name ?? `${number}-v${v.version}.pdf`,
      caption,
      templateParams: [firstName, number],
      fileUrl,
    })
    const { error } = await supabase.rpc('contract_register_delivery', {
      p_version: versionId, p_channel: 'whatsapp', p_to: to, p_provider: provider.id, p_message_id: sent.messageId,
    })
    if (error) return dbError(error, 'A mensagem foi enviada, mas o registro falhou. Avise o administrador.')
    refresh()
    return { ok: true, message: `Contrato enviado pelo WhatsApp para ${formatPhone(to)}. Aguardando assinatura.` }
  } catch (e) {
    const message = e instanceof WhatsappError ? e.message : 'Falha inesperada no envio pelo WhatsApp.'
    const detail = e instanceof WhatsappError ? `${e.message}${e.detail ? ` (${e.detail})` : ''}` : String(e)
    console.error('[whatsapp]', detail)
    await supabase.rpc('contract_log_whatsapp_failure', { p_version: versionId, p_to: to, p_provider: provider.id, p_error: detail })
    refresh()
    return { ok: false, error: message }
  }
}

export async function registerManualDeliveryAction(versionId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('contracts.manage')
  if (!uuid.safeParse(versionId).success) return { ok: false, error: 'Contrato inválido.' }
  const parsed = manualDeliverySchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const to = [DELIVERY_MEANS[parsed.data.mean], parsed.data.detail].filter(Boolean).join(' · ')
  const supabase = await createClient()
  const { error } = await supabase.rpc('contract_register_delivery', { p_version: versionId, p_channel: 'manual', p_to: to })
  if (error) return dbError(error)
  refresh()
  return { ok: true, message: 'Entrega registrada. Contrato aguardando assinatura.' }
}

/**
 * Registra o PDF assinado já enviado pelo navegador ao bucket privado.
 * O servidor baixa o arquivo, confere que é PDF, procura a assinatura digital e calcula o SHA-256.
 */
export async function registerSignedContractAction(input: unknown): Promise<ActionResult<{ needsConfirmation?: boolean }>> {
  await requirePermission('contracts.manage')
  const parsed = signedSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const d = parsed.data
  const supabase = await createClient()
  const v = await loadVersion(supabase, d.versionId)
  if (!v) return { ok: false, error: 'Esta não é a versão atual do contrato. Atualize a página.' }

  const prefix = `${v.contract!.rental_id}/${v.id}/assinado-`
  if (!d.path.startsWith(prefix) || !/^[0-9a-f-]{36}\.pdf$/.test(d.path.slice(prefix.length))) {
    return { ok: false, error: 'Caminho do arquivo inválido.' }
  }
  const { data: blob, error: downloadError } = await supabase.storage.from(CONTRACTS_BUCKET).download(d.path)
  if (downloadError || !blob) return { ok: false, error: 'O arquivo não foi encontrado no armazenamento. Envie novamente.' }
  const bytes = new Uint8Array(await blob.arrayBuffer())

  const reject = async (error: string) => {
    await removeContractObjects([d.path])
    return { ok: false as const, error }
  }
  if (bytes.byteLength > MAX_PDF) return reject('O PDF assinado deve ter até 20 MB.')
  if (!isPdf(bytes)) return reject('O arquivo enviado não é um PDF válido.')
  const detected = hasDigitalSignature(bytes)
  if (!detected && !d.allowUnsigned) {
    return reject('Nenhuma assinatura digital foi encontrada no PDF. Se o contrato foi assinado à mão e digitalizado, confirme o registro sem assinatura digital.')
  }

  const { error } = await supabase.rpc('contract_register_signed', {
    p_version: d.versionId,
    p_path: d.path,
    p_sha256: sha256Hex(bytes),
    p_size: bytes.byteLength,
    p_file_name: d.fileName ?? 'contrato-assinado.pdf',
    p_signed_on: d.signedOn,
    p_signature_detected: detected,
    p_confirmed: d.confirmed,
  })
  if (error) {
    await removeContractObjects([d.path])
    return dbError(error, 'Não foi possível registrar o contrato assinado.')
  }
  refresh()
  return { ok: true, message: 'Contrato assinado registrado. O original e o assinado ficam guardados com hash SHA-256.' }
}

export async function cancelContractAction(versionId: string, input: unknown): Promise<ActionResult> {
  await requirePermission('contracts.cancel')
  if (!uuid.safeParse(versionId).success) return { ok: false, error: 'Contrato inválido.' }
  const parsed = cancelContractSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const supabase = await createClient()
  const { error } = await supabase.rpc('contract_cancel', { p_version: versionId, p_reason: parsed.data.reason })
  if (error) return dbError(error)
  refresh()
  return { ok: true, message: 'Contrato cancelado.' }
}

// -----------------------------------------------------------------------------
// Modelos de contrato (administrador)
// -----------------------------------------------------------------------------

export async function newTemplateDraftAction(fromId: string): Promise<ActionResult<{ id: string }>> {
  await requirePermission('contracts.templates')
  if (!uuid.safeParse(fromId).success) return { ok: false, error: 'Modelo inválido.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('contract_template_new_draft', { p_from: fromId })
  if (error || !data) return dbError(error)
  revalidatePath('/configuracoes/contratos')
  return { ok: true, message: 'Rascunho criado a partir do modelo.', data: { id: data } }
}

export async function saveTemplateDraftAction(id: string, input: unknown): Promise<ActionResult> {
  await requirePermission('contracts.templates')
  if (!uuid.safeParse(id).success) return { ok: false, error: 'Modelo inválido.' }
  const supabase = await createClient()
  const { data: current } = await supabase.from('contract_templates').select('layout').eq('id', id).maybeSingle()
  if (!current) return { ok: false, error: 'Modelo não encontrado.' }
  const parsed = templateSchema.safeParse({ ...(input as object), layout: current.layout })
  if (!parsed.success) return validationError(parsed.error)
  const { data, error } = await supabase
    .from('contract_templates')
    .update({ name: parsed.data.name, notes: parsed.data.notes, clauses: parsed.data.clauses })
    .eq('id', id)
    .is('published_at', null)
    .select('id')
  if (error) return dbError(error)
  if (!data?.length) return { ok: false, error: 'Só rascunhos podem ser editados.' }
  revalidatePath('/configuracoes/contratos')
  return { ok: true, message: 'Rascunho salvo.' }
}

export async function publishTemplateAction(id: string, legalReviewed: boolean): Promise<ActionResult> {
  await requirePermission('contracts.templates')
  if (!uuid.safeParse(id).success) return { ok: false, error: 'Modelo inválido.' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('contract_template_publish', { p_id: id, p_legal_reviewed: legalReviewed === true })
  if (error) return dbError(error)
  revalidatePath('/configuracoes/contratos')
  return { ok: true, message: 'Modelo publicado. Os próximos contratos usarão esta versão.' }
}

export async function deleteTemplateDraftAction(id: string): Promise<ActionResult> {
  await requirePermission('contracts.templates')
  if (!uuid.safeParse(id).success) return { ok: false, error: 'Modelo inválido.' }
  const supabase = await createClient()
  const { data, error } = await supabase.from('contract_templates').delete().eq('id', id).is('published_at', null).select('id')
  if (error) return dbError(error)
  if (!data?.length) return { ok: false, error: 'Só rascunhos podem ser excluídos.' }
  revalidatePath('/configuracoes/contratos')
  return { ok: true, message: 'Rascunho excluído.' }
}

export async function setRequireSignedContractAction(value: boolean): Promise<ActionResult> {
  await requirePermission('settings.company')
  const supabase = await createClient()
  const { error } = await supabase.from('company_settings').update({ require_signed_contract: value === true }).eq('id', 1)
  if (error) return dbError(error)
  revalidatePath('/configuracoes/contratos')
  return { ok: true, message: value ? 'A ativação passa a exigir contrato assinado.' : 'A ativação não exige mais contrato assinado.' }
}
