import type { Database } from '@/types/database'

type Enums = Database['public']['Enums']

/**
 * Destinos de upload. Cada um define bucket, tabela e o padrão de caminho:
 * o servidor só registra arquivos cujo caminho pertence ao registro informado.
 */
export const MEDIA_TARGETS = {
  driver_document: {
    bucket: 'drivers',
    table: 'driver_documents',
    parentColumn: 'driver_id',
    pathPrefix: (id: string, kind: string) => `${id}/${kind}/`,
    acceptsPdf: true,
    personalData: true,
    // A foto de perfil aparece no cabeçalho do motorista: precisa ser imagem.
    imageOnlyKinds: ['foto_perfil'],
  },
  vehicle_photo: {
    bucket: 'vehicles',
    table: 'vehicle_photos',
    parentColumn: 'vehicle_id',
    pathPrefix: (id: string, kind: string) => `${id}/photos/${kind}/`,
    acceptsPdf: false,
    personalData: false,
  },
  vehicle_document: {
    bucket: 'vehicles',
    table: 'vehicle_documents',
    parentColumn: 'vehicle_id',
    pathPrefix: (id: string, kind: string) => `${id}/docs/${kind}/`,
    acceptsPdf: true,
    personalData: false,
  },
  maintenance_file: {
    bucket: 'vehicles',
    table: 'maintenance_files',
    parentColumn: 'maintenance_id',
    pathPrefix: (id: string, kind: string) => `maintenance/${id}/${kind}/`,
    acceptsPdf: true,
    personalData: false,
  },
  expense_file: {
    bucket: 'financial-documents',
    table: 'expense_files',
    parentColumn: 'expense_id',
    pathPrefix: (id: string, kind: string) => `expenses/${id}/${kind}/`,
    acceptsPdf: true,
    personalData: false,
  },
  payment_file: {
    bucket: 'financial-documents',
    table: 'payment_files',
    parentColumn: 'payment_id',
    pathPrefix: (id: string, kind: string) => `payments/${id}/${kind}/`,
    acceptsPdf: true,
    personalData: false,
  },
} as const

/** Tipos que aceitam apenas imagens, mesmo quando o destino aceita PDF. */
export function isImageOnlyKind(target: MediaTarget, kind: string): boolean {
  const cfg = MEDIA_TARGETS[target]
  return !cfg.acceptsPdf || ('imageOnlyKinds' in cfg && (cfg.imageOnlyKinds as readonly string[]).includes(kind))
}

/** Página a revalidar depois de enviar/remover arquivos de cada destino. */
export function mediaParentPath(target: MediaTarget, parentId: string): string {
  switch (target) {
    case 'driver_document':
      return `/motoristas/${parentId}`
    case 'vehicle_photo':
    case 'vehicle_document':
      return `/veiculos/${parentId}`
    case 'maintenance_file':
      return `/manutencao/${parentId}`
    case 'expense_file':
      return `/financeiro/despesas/${parentId}`
    case 'payment_file':
      return `/financeiro/recebimentos/${parentId}`
  }
}

export type MediaTarget = keyof typeof MEDIA_TARGETS
export type MediaKind =
  | Enums['driver_document_kind'] | Enums['vehicle_photo_kind'] | Enums['vehicle_document_kind']
  | Enums['maintenance_file_kind'] | Enums['finance_file_kind']

export type MediaItem = {
  id: string
  kind: string
  caption: string | null
  fileName: string | null
  mimeType: string
  sizeBytes: number
  createdAt: string
  uploadedBy: string | null
  url: string | null
  thumbUrl: string | null
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
