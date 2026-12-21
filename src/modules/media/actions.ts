'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requirePermission, requireProfile } from '@/lib/auth/session'
import { dbError, type ActionResult } from '@/lib/actions'
import { isImageOnlyKind, MAX_UPLOAD_BYTES, MEDIA_TARGETS, mediaParentPath, type MediaItem, type MediaTarget } from './config'

const SIGNED_URL_SECONDS = 600

const targetSchema = z.enum(Object.keys(MEDIA_TARGETS) as [MediaTarget, ...MediaTarget[]])

const registerSchema = z.object({
  target: targetSchema,
  parentId: z.uuid(),
  kind: z.string().regex(/^[a-z_]{2,40}$/),
  path: z.string().max(300),
  thumbPath: z.string().max(300).nullable(),
  fileName: z.string().max(255).nullable(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  sizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  caption: z.string().trim().max(200).nullable().optional(),
})

const FILE_NAME = /^[0-9a-f-]{36}(\.thumb)?\.(jpg|jpeg|png|webp|pdf)$/

/**
 * Registra no banco um arquivo já enviado pelo navegador ao Storage (upload protegido por RLS).
 * Valida que o caminho pertence ao registro e ao tipo informados e que o arquivo existe.
 */
export async function registerMediaAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requireProfile()
  const parsed = registerSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Dados do arquivo inválidos.' }
  const data = parsed.data
  const cfg = MEDIA_TARGETS[data.target]
  if (data.mimeType === 'application/pdf' && isImageOnlyKind(data.target, data.kind)) {
    return { ok: false, error: data.kind === 'foto_perfil' ? 'A foto de perfil precisa ser uma imagem (JPG ou PNG), não PDF.' : 'Este campo aceita apenas imagens.' }
  }

  const prefix = cfg.pathPrefix(data.parentId, data.kind)
  const validPath = (p: string) => p.startsWith(prefix) && FILE_NAME.test(p.slice(prefix.length))
  if (!validPath(data.path) || (data.thumbPath && !validPath(data.thumbPath))) {
    return { ok: false, error: 'Caminho de arquivo inválido.' }
  }

  const supabase = await createClient()
  const { data: exists } = await supabase.storage.from(cfg.bucket).exists(data.path)
  if (!exists) return { ok: false, error: 'O arquivo não foi encontrado no armazenamento. Envie novamente.' }

  const row = {
    [cfg.parentColumn]: data.parentId,
    kind: data.kind,
    storage_path: data.path,
    thumb_path: data.thumbPath,
    mime_type: data.mimeType,
    size_bytes: data.sizeBytes,
    sha256: data.sha256,
    ...(data.target === 'vehicle_photo' ? { caption: data.caption ?? null } : { file_name: data.fileName }),
  }

  // Tabela escolhida por configuração fixa (MEDIA_TARGETS), nunca pela entrada do usuário.
  const { data: inserted, error } = await supabase.from(cfg.table).insert(row as never).select('id').single()
  if (error || !inserted) {
    await removeOrphans(cfg.bucket, cfg.table, [data.path, data.thumbPath])
    return dbError(error, 'Não foi possível registrar o arquivo.')
  }

  revalidateParent(data.target, data.parentId)
  return { ok: true, message: 'Arquivo enviado.', data: { id: (inserted as { id: string }).id } }
}

/** Lista os arquivos de um registro com URLs assinadas temporárias. Acesso a dados pessoais é auditado. */
export async function listMediaAction(target: MediaTarget, parentId: string): Promise<ActionResult<MediaItem[]>> {
  await requireProfile()
  if (!targetSchema.safeParse(target).success || !z.uuid().safeParse(parentId).success) {
    return { ok: false, error: 'Parâmetros inválidos.' }
  }
  const cfg = MEDIA_TARGETS[target]
  const supabase = await createClient()

  const columns = target === 'vehicle_photo'
    ? 'id, kind, caption, storage_path, thumb_path, mime_type, size_bytes, created_at, profiles:uploaded_by(full_name)'
    : 'id, kind, file_name, storage_path, thumb_path, mime_type, size_bytes, created_at, profiles:uploaded_by(full_name)'

  const { data: rows, error } = await supabase
    .from(cfg.table)
    .select(columns)
    .eq(cfg.parentColumn as never, parentId)
    .order('created_at', { ascending: false })
  if (error) return dbError(error, 'Não foi possível carregar os arquivos.')

  type Row = {
    id: string; kind: string; caption?: string | null; file_name?: string | null; storage_path: string; thumb_path: string | null
    mime_type: string; size_bytes: number; created_at: string; profiles: { full_name: string } | null
  }
  const list = (rows ?? []) as unknown as Row[]
  const paths = list.flatMap((r) => [r.storage_path, r.thumb_path]).filter((p): p is string => Boolean(p))
  const urls = new Map<string, string>()
  if (paths.length) {
    const { data: signed } = await supabase.storage.from(cfg.bucket).createSignedUrls(paths, SIGNED_URL_SECONDS)
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl)
  }

  if (cfg.personalData && list.length) {
    await supabase.rpc('log_event', {
      p_action: `${cfg.table}.viewed`,
      p_table_name: target === 'driver_document' ? 'drivers' : 'vehicles',
      p_record_id: parentId,
      p_context: { files: list.length },
    })
  }

  return {
    ok: true,
    data: list.map((r) => ({
      id: r.id,
      kind: r.kind,
      caption: r.caption ?? null,
      fileName: r.file_name ?? null,
      mimeType: r.mime_type,
      sizeBytes: r.size_bytes,
      createdAt: r.created_at,
      uploadedBy: r.profiles?.full_name ?? null,
      url: urls.get(r.storage_path) ?? null,
      thumbUrl: r.thumb_path ? (urls.get(r.thumb_path) ?? null) : null,
    })),
  }
}

/** Remove um arquivo (registro + objetos). Restrito a administradores e gerentes. */
export async function deleteMediaAction(target: MediaTarget, id: string): Promise<ActionResult> {
  await requirePermission('documents.delete')
  if (!targetSchema.safeParse(target).success || !z.uuid().safeParse(id).success) return { ok: false, error: 'Parâmetros inválidos.' }
  const cfg = MEDIA_TARGETS[target]
  const supabase = await createClient()

  const { data: row, error: readError } = await supabase
    .from(cfg.table)
    .select(`storage_path, thumb_path, ${cfg.parentColumn}`)
    .eq('id', id)
    .maybeSingle()
  if (readError || !row) return { ok: false, error: 'Arquivo não encontrado.' }
  const r = row as unknown as Record<string, string | null>

  const { error } = await supabase.from(cfg.table).delete().eq('id', id)
  if (error) return dbError(error, 'Não foi possível remover o arquivo.')

  const paths = [r.storage_path, r.thumb_path].filter((p): p is string => Boolean(p))
  const { error: storageError } = await supabase.storage.from(cfg.bucket).remove(paths)
  if (storageError) console.error('[media] remove', storageError)

  revalidateParent(target, r[cfg.parentColumn] as string)
  return { ok: true, message: 'Arquivo removido.' }
}

/**
 * Limpeza de arquivos enviados cujo registro falhou (usa a service role: o usuário pode não ter
 * permissão de remoção). Nunca remove um caminho que já pertence a um registro existente —
 * do contrário, reenviar o caminho de um arquivo alheio apagaria o original.
 */
async function removeOrphans(bucket: string, table: string, paths: (string | null)[]) {
  const list = paths.filter((p): p is string => Boolean(p))
  if (!list.length) return
  const admin = createAdminClient()
  const quoted = list.map((p) => `"${p.replace(/"/g, '')}"`).join(',')
  // Tabela vem de MEDIA_TARGETS (configuração fixa), nunca da entrada do usuário.
  const { data: used, error: checkError } = await admin.from(table as never).select('storage_path, thumb_path')
    .or(`storage_path.in.(${quoted}),thumb_path.in.(${quoted})`)
  if (checkError) return console.error('[media] orphan check', checkError)
  const taken = new Set(((used ?? []) as { storage_path: string; thumb_path: string | null }[]).flatMap((u) => [u.storage_path, u.thumb_path]))
  const free = list.filter((p) => !taken.has(p))
  if (!free.length) return
  const { error } = await admin.storage.from(bucket).remove(free)
  if (error) console.error('[media] orphan cleanup', error)
}

function revalidateParent(target: MediaTarget, parentId: string) {
  revalidatePath(mediaParentPath(target, parentId))
}
