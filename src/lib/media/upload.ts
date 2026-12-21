'use client'

import { createClient } from '@/lib/supabase/client'
import { isImageOnlyKind, MAX_UPLOAD_BYTES, MEDIA_TARGETS, type MediaTarget } from '@/modules/media/config'
import { registerMediaAction } from '@/modules/media/actions'
import { processFile, UnsupportedFileError } from './process-file'

/**
 * Compacta (imagens), envia ao Storage privado e registra no banco um arquivo.
 * Lança UnsupportedFileError com mensagem para a pessoa; outros erros são de rede/servidor.
 */
export async function uploadMediaFile({ target, parentId, kind, file, caption }: {
  target: MediaTarget
  parentId: string
  kind: string
  file: File
  caption?: string | null
}): Promise<void> {
  const cfg = MEDIA_TARGETS[target]
  if (file.size > 40 * 1024 * 1024) throw new UnsupportedFileError('Arquivo muito grande (máx. 40 MB antes da compressão).')
  const imageOnly = isImageOnlyKind(target, kind)
  if (imageOnly && file.type === 'application/pdf') {
    throw new UnsupportedFileError(kind === 'foto_perfil'
      ? 'A foto de perfil precisa ser uma imagem (JPG ou PNG), não PDF. Para documentos em PDF, escolha outro tipo.'
      : 'Este campo aceita apenas fotos.')
  }
  const processed = await processFile(file, !imageOnly)
  if (processed.main.size > MAX_UPLOAD_BYTES) throw new UnsupportedFileError('O arquivo final passa de 10 MB.')

  const uuid = crypto.randomUUID()
  const prefix = cfg.pathPrefix(parentId, kind)
  const path = `${prefix}${uuid}.${processed.extension}`
  const thumbPath = processed.thumb ? `${prefix}${uuid}.thumb.jpg` : null

  const bucket = createClient().storage.from(cfg.bucket)
  const { error: upError } = await bucket.upload(path, processed.main, { contentType: processed.mimeType, upsert: false })
  if (upError) throw new Error(upError.message)
  if (processed.thumb && thumbPath) {
    await bucket.upload(thumbPath, processed.thumb, { contentType: 'image/jpeg', upsert: false })
  }

  const result = await registerMediaAction({
    target,
    parentId,
    kind,
    path,
    thumbPath,
    fileName: file.name.slice(0, 255) || null,
    mimeType: processed.mimeType,
    sizeBytes: processed.main.size,
    sha256: processed.sha256,
    caption: caption ?? null,
  })
  if (!result.ok) throw new UnsupportedFileError(result.error)
}

export function uploadErrorMessage(error: unknown): string {
  return error instanceof UnsupportedFileError ? error.message : 'Falha no envio. Verifique a conexão e tente novamente.'
}
