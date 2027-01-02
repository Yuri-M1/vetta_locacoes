'use server'

import { after } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { validationError, type ActionResult } from '@/lib/actions'
import { driverLeadSchema, leadFilesMetaSchema, LEAD_MAX_FILE_BYTES } from '@/schemas/driver-leads'
import { consentText, isPublicCode, sanitizeUtm } from './format'
import { sendSubmissionEmails, type SubmittedLead } from './service'

/**
 * Formulário público do motorista interessado (sem sessão). A service role é usada só aqui, depois
 * da validação, e as funções do banco conferem o anúncio, o limite por conexão e o token do envio.
 * Fluxo: startDriverLeadAction (dados → URLs de envio assinadas) → navegador envia os arquivos →
 * finishDriverLeadAction (confere os arquivos, libera para a locadora e manda os e-mails).
 */

const BUCKET = 'driver-leads'
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Hash do IP (com sal): limita cadastros por conexão sem guardar o endereço. */
async function ipHash(): Promise<string> {
  const h = await headers()
  const ip = h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip') ?? 'desconhecido'
  return sha256Hex(`${process.env.SIGNUP_IP_SALT ?? 'rodatrampo'}:motorista:${ip}`)
}

function randomToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')
}

export type LeadUpload = { kind: string; path: string; token: string }

export async function startDriverLeadAction(
  code: string,
  input: unknown,
  files: unknown,
  utm: unknown,
): Promise<ActionResult<{ leadId: string; submitToken: string; uploads: LeadUpload[] }>> {
  if (!isPublicCode(code)) return { ok: false, error: 'Link de cadastro inválido.' }
  const parsed = driverLeadSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error)
  const { website, ...fields } = parsed.data
  const data = Object.fromEntries(Object.entries(fields).filter(([k]) => k !== 'consent'))
  if (website) return { ok: false, error: 'Não foi possível enviar o cadastro.' }
  const meta = leadFilesMetaSchema.safeParse(files)
  if (!meta.success) return { ok: false, error: meta.error.issues[0]?.message ?? 'Revise os arquivos.' }

  const db = createAdminClient()
  const { data: info } = await db.rpc('driver_signup_info', { p_code: code })
  const company = (info as { accepting?: boolean; company_name?: string } | null)
  if (!company) return { ok: false, error: 'Anúncio não encontrado.' }
  if (!company.accepting) return { ok: false, error: 'Este anúncio não está mais recebendo cadastros.' }

  const submitToken = randomToken()
  const { data: leadId, error } = await db.rpc('driver_lead_create', {
    p_code: code,
    p_data: { ...data, consent_text: consentText(company.company_name ?? 'a locadora'), utm: sanitizeUtm(utm) },
    p_ip_hash: await ipHash(),
    p_token_hash: await sha256Hex(submitToken),
  })
  if (error || !leadId) {
    if (error?.code === 'RT429') return { ok: false, error: 'Muitos cadastros a partir desta conexão. Tente novamente mais tarde.' }
    if (error?.code === 'P0001' || error?.code === 'P0002') return { ok: false, error: error.message }
    console.error('[interessados] driver_lead_create', error)
    return { ok: false, error: 'Não foi possível enviar o cadastro. Confira os dados e tente novamente.' }
  }

  const uploads: LeadUpload[] = []
  for (const f of meta.data) {
    const path = `${leadId}/${f.kind}/${crypto.randomUUID()}.${EXT[f.mime_type]}`
    const { data: signed, error: signError } = await db.storage.from(BUCKET).createSignedUploadUrl(path)
    if (signError || !signed) {
      console.error('[interessados] URL de envio', signError?.message)
      return { ok: false, error: 'Não foi possível preparar o envio dos documentos. Tente novamente.' }
    }
    uploads.push({ kind: f.kind, path: signed.path, token: signed.token })
  }
  return { ok: true, data: { leadId: leadId as string, submitToken, uploads } }
}

const finishSchema = z.object({
  leadId: z.uuid(),
  submitToken: z.string().regex(/^[0-9a-f]{64}$/),
  paths: z.array(z.string().max(200)).min(2).max(11),
})

export async function finishDriverLeadAction(input: unknown): Promise<ActionResult<{ companyName: string }>> {
  const parsed = finishSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Envio inválido. Preencha o cadastro novamente.' }
  const { leadId, submitToken, paths } = parsed.data
  const pathRe = new RegExp(`^${leadId}/(comprovante_residencia|cnh|prints_app|selfie_documento)/[0-9a-f-]{36}\\.(jpg|png|webp|pdf)$`)
  if (!paths.every((p) => pathRe.test(p)) || new Set(paths).size !== paths.length) {
    return { ok: false, error: 'Envio inválido. Preencha o cadastro novamente.' }
  }

  // Confere cada arquivo no armazenamento (tipo e tamanho reais, não os informados pelo navegador).
  const db = createAdminClient()
  const files: { kind: string; path: string; mime_type: string; size_bytes: number }[] = []
  for (const path of paths) {
    const { data: info, error } = await db.storage.from(BUCKET).info(path)
    if (error || !info) return { ok: false, error: 'Um dos documentos não chegou. Verifique a conexão e tente enviar de novo.' }
    const size = Number(info.size ?? 0)
    const mime = String(info.contentType ?? '').split(';')[0]
    if (!EXT[mime] || size <= 0 || size > LEAD_MAX_FILE_BYTES) return { ok: false, error: 'Um dos documentos tem formato ou tamanho inválido.' }
    files.push({ kind: path.split('/')[1], path, mime_type: mime, size_bytes: size })
  }

  const { data, error } = await db.rpc('driver_lead_submit', { p_lead: leadId, p_token_hash: await sha256Hex(submitToken), p_files: files })
  if (error || !data) {
    if (error?.code === 'P0001' || error?.code === 'P0002' || error?.code === '22023') return { ok: false, error: error.message }
    console.error('[interessados] driver_lead_submit', error)
    return { ok: false, error: 'Não foi possível concluir o envio. Tente novamente.' }
  }
  const lead = data as unknown as SubmittedLead
  after(async () => {
    try {
      await sendSubmissionEmails(lead)
    } catch (e) {
      console.error('[interessados] e-mails', e instanceof Error ? e.message : e)
    }
  })
  return { ok: true, data: { companyName: lead.company_name } }
}
