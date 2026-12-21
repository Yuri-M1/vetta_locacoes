'use client'

import imageCompression from 'browser-image-compression'

export type ProcessedFile = {
  main: Blob
  thumb: Blob | null
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf'
  extension: 'jpg' | 'pdf'
  sha256: string
}

const MAIN_MAX_PX = 1920
const THUMB_MAX_PX = 480

export class UnsupportedFileError extends Error {}

/**
 * Prepara um arquivo para upload:
 * - imagens: corrige orientação, reduz para no máximo 1920px em JPEG e gera miniatura de 480px;
 * - PDFs: enviados sem alteração.
 * O hash SHA-256 é calculado sobre o arquivo final enviado (integridade).
 */
export async function processFile(file: File, allowPdf: boolean): Promise<ProcessedFile> {
  if (file.type === 'application/pdf') {
    if (!allowPdf) throw new UnsupportedFileError('Este campo aceita apenas fotos.')
    return { main: file, thumb: null, mimeType: 'application/pdf', extension: 'pdf', sha256: await sha256(file) }
  }
  if (!file.type.startsWith('image/') && file.type !== '') {
    throw new UnsupportedFileError('Formato não suportado. Envie uma foto (JPG, PNG) ou PDF.')
  }

  try {
    const main = await imageCompression(file, {
      maxWidthOrHeight: MAIN_MAX_PX,
      maxSizeMB: 1.5,
      fileType: 'image/jpeg',
      initialQuality: 0.82,
      useWebWorker: true,
    })
    const thumb = await imageCompression(main, {
      maxWidthOrHeight: THUMB_MAX_PX,
      maxSizeMB: 0.15,
      fileType: 'image/jpeg',
      initialQuality: 0.75,
      useWebWorker: true,
    })
    return { main, thumb, mimeType: 'image/jpeg', extension: 'jpg', sha256: await sha256(main) }
  } catch {
    // Ex.: HEIC em navegadores que não decodificam o formato.
    throw new UnsupportedFileError('Não foi possível ler esta imagem. Tire a foto novamente ou use JPG/PNG.')
  }
}

export async function sha256(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}
