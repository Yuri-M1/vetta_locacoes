import { History } from 'lucide-react'
import { formatDateTime } from '@/lib/br/date'
import { DRIVER_DOCUMENT_KINDS, DRIVER_STATUS, FIELD_LABELS, VEHICLE_DOCUMENT_KINDS, VEHICLE_PHOTO_KINDS, VEHICLE_STATUS } from '@/lib/labels'
import { EmptyState } from './empty-state'

export type HistoryEntry = {
  occurred_at: string
  action: string
  table_name: string
  changed_fields: string[] | null
  actor_name: string
  details: { kind?: string; from?: string; to?: string } | null
}

const KIND_LABELS: Record<string, Record<string, string>> = {
  driver_documents: DRIVER_DOCUMENT_KINDS,
  vehicle_photos: VEHICLE_PHOTO_KINDS,
  vehicle_documents: VEHICLE_DOCUMENT_KINDS,
}
const STATUS_LABELS: Record<string, string> = Object.fromEntries(
  [...Object.entries(DRIVER_STATUS), ...Object.entries(VEHICLE_STATUS)].map(([k, v]) => [k, v.label]),
)

function describe(e: HistoryEntry): string {
  const kind = e.details?.kind ? (KIND_LABELS[e.table_name]?.[e.details.kind] ?? e.details.kind) : ''
  if (e.table_name in KIND_LABELS) {
    const noun = e.table_name === 'vehicle_photos' ? 'foto' : 'documento'
    return e.action === 'INSERT' ? `Enviou ${noun}: ${kind}` : `Removeu ${noun}: ${kind}`
  }
  if (e.action.endsWith('.viewed')) return 'Visualizou os documentos'
  if (e.action === 'INSERT') return 'Cadastro criado'
  if (e.action === 'DELETE') return 'Registro removido'
  if (e.action === 'UPDATE') {
    const fields = e.changed_fields ?? []
    if (fields.includes('deleted_at')) return 'Registro excluído'
    const parts: string[] = []
    if (e.details?.from && e.details?.to) {
      parts.push(`Situação: ${STATUS_LABELS[e.details.from] ?? e.details.from} → ${STATUS_LABELS[e.details.to] ?? e.details.to}`)
    }
    const others = fields.filter((f) => f !== 'status' && f !== 'search_name' && f !== 'search_text').map((f) => FIELD_LABELS[f] ?? f)
    if (others.length) parts.push(`Alterou ${others.join(', ')}`)
    return parts.join(' · ') || 'Alteração'
  }
  return e.action
}

export function HistoryTimeline({ entries }: { entries: HistoryEntry[] }) {
  if (!entries.length) return <EmptyState icon={History} title="Sem histórico" description="As alterações deste cadastro aparecerão aqui." />
  return (
    <ol className="relative grid gap-4 border-l border-border pl-5">
      {entries.map((e, i) => (
        <li key={`${e.occurred_at}-${i}`} className="relative">
          <span className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full bg-signal ring-4 ring-background" aria-hidden />
          <p className="text-sm">{describe(e)}</p>
          <p className="text-xs text-muted-foreground">{formatDateTime(e.occurred_at)} · {e.actor_name}</p>
        </li>
      ))}
    </ol>
  )
}
