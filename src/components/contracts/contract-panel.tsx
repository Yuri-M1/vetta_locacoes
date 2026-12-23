import { AlertTriangle, Download, Eye, FileText, Scale } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { DetailList } from '@/components/common/detail-list'
import { EmptyState } from '@/components/common/empty-state'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate, formatDateTime } from '@/lib/br/date'
import { formatPhone, toE164 } from '@/lib/br/phone'
import { CONTRACT_STATUS } from '@/lib/labels'
import { formatRentalNumber } from '@/lib/rentals'
import { GOVBR_SIGNER_URL, GOVBR_VALIDATOR_URL, signingInstructions } from '@/lib/integrations/signature'
import { whatsappStatus } from '@/lib/integrations/whatsapp'
import { CONTRACT_FIELDS, CONTRACT_KINDS, formatContractNumber, isContractField, type ContractKind } from '@/modules/contracts/template'
import { ContractActions } from '@/modules/contracts/contract-actions'
import type { ContractVersion, RentalContract } from '@/modules/contracts/queries'

/** Data (AAAA-MM-DD) de um instante no fuso de Brasília. */
const dateInBR = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

function DocLinks({ doc, label }: { doc: ContractVersion['documents'][number]; label: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/60 px-3 py-2">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-medium"><FileText className="size-4 text-signal" /> {label}</p>
        <p className="truncate font-mono text-[11px] text-muted-foreground" title={doc.sha256}>
          SHA-256 {doc.sha256.slice(0, 16)}… · {fmtSize(doc.size_bytes)}
        </p>
      </div>
      <div className="flex gap-1">
        <a href={`/contratos/documentos/${doc.id}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-accent">
          <Eye className="size-4" /> Ver
        </a>
        <a href={`/contratos/documentos/${doc.id}?download=1`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-accent">
          <Download className="size-4" /> Baixar
        </a>
      </div>
    </div>
  )
}

function versionFacts(v: ContractVersion) {
  return [
    { label: 'Gerado em', value: `${formatDateTime(v.generated_at)}${v.generated_by_profile ? ` por ${v.generated_by_profile.full_name}` : ''}` },
    { label: 'Modelo', value: v.template ? `${CONTRACT_KINDS[v.template.kind as ContractKind]?.label ?? 'Contrato'} · versão ${v.template.version}${v.template.legal_reviewed ? ' · revisado por advogado' : ' · pendente de revisão jurídica'}` : null },
    ...(v.sent_at ? [{
      label: v.sent_channel === 'whatsapp' ? 'Enviado pelo WhatsApp' : 'Entrega registrada',
      value: `${formatDateTime(v.sent_at)} · ${v.sent_channel === 'whatsapp' ? formatPhone(v.sent_to) : v.sent_to}${v.sent_by_profile ? ` · por ${v.sent_by_profile.full_name}` : ''}`,
      wide: true,
    }] : []),
    ...(v.signed_on ? [
      { label: 'Assinado em', value: formatDate(v.signed_on) },
      { label: 'Assinatura digital no PDF', value: v.signature_detected ? 'Encontrada' : 'Não encontrada (assinatura à mão)' },
      { label: 'Registrado', value: `${formatDateTime(v.signed_at)}${v.signed_by_profile ? ` por ${v.signed_by_profile.full_name}` : ''}`, wide: true },
    ] : []),
    ...(v.canceled_at ? [{ label: 'Cancelado', value: `${formatDateTime(v.canceled_at)}${v.canceled_by_profile ? ` por ${v.canceled_by_profile.full_name}` : ''} · ${v.cancel_reason}`, wide: true }] : []),
  ]
}

/** Aba Contrato da locação: versão atual, documentos, envio, assinatura e histórico de versões. */
export function ContractPanel({ rental, data, canCancel, today }: {
  rental: { id: string; number: number; status: string; contractKind: string }
  data: RentalContract
  canCancel: boolean
  today: string
}) {
  const { contract, current, versions, missing, stale } = data
  const closed = rental.status === 'encerrada' || rental.status === 'cancelada'
  const pending = current && ['gerado', 'enviado_whatsapp', 'aguardando_assinatura'].includes(current.status)
  const canGenerate = !closed && missing.length === 0 && (!current || pending || current.status === 'cancelado')
  const wa = whatsappStatus()
  const number = formatContractNumber(rental.number)
  const phone = data.driverPhone ? toE164(data.driverPhone) : null
  const firstName = (data.driverName ?? '').trim().split(/\s+/)[0]
  const manualLink = phone && current
    ? `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(
        [`Olá, ${firstName}! Segue o contrato ${number} (versão ${current.version}) da sua locação ${formatRentalNumber(rental.number)}.`, '', 'Como assinar:',
          ...signingInstructions().map((s, i) => `${i + 1}. ${s}`)].join('\n'))}`
    : null
  const original = current?.documents.find((d) => d.kind === 'original')
  const signed = current?.documents.find((d) => d.kind === 'assinado')
  const older = versions.filter((v) => v.id !== current?.id)
  const kindOf = (k: string | null | undefined) => (k && k in CONTRACT_KINDS ? (k as ContractKind) : 'locacao')
  const currentKind = current ? kindOf(current.template?.kind) : null
  const rentalKind = kindOf(rental.contractKind)

  const actions = (
    <ContractActions
      rentalId={rental.id}
      versionId={current?.id ?? null}
      status={current?.status ?? null}
      canGenerate={canGenerate}
      generateLabel={current && current.status !== 'cancelado' ? 'Gerar nova versão' : 'Gerar contrato'}
      contractKind={rentalKind}
      canCancel={canCancel}
      whatsapp={{
        configured: wa.configured,
        reason: wa.configured ? null : `a integração com o WhatsApp não está configurada (${wa.missing.join(', ')}).`,
      }}
      manualLink={manualLink}
      today={today}
      generatedOn={current ? dateInBR(current.generated_at) : null}
    />
  )

  return (
    <div className="grid gap-4">
      {missing.length > 0 && !closed && (
        <div role="alert" className="grid gap-1 rounded-xl bg-warning/10 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-warning"><AlertTriangle className="size-4" /> Faltam dados para gerar o contrato</p>
          <ul className="list-disc pl-5 text-muted-foreground">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}

      {!current ? (
        <Card><CardContent className="grid gap-4">
          <EmptyState icon={FileText} title="Nenhum contrato gerado"
            description={closed ? 'Esta locação foi encerrada ou cancelada sem contrato registrado no sistema.' : 'O contrato é gerado com os dados reais da locação, do motorista, do veículo e da empresa.'} />
          {!closed && <div className="flex justify-center">{actions}</div>}
        </CardContent></Card>
      ) : (
        <Card><CardContent className="grid gap-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold tracking-wide text-signal uppercase">{CONTRACT_KINDS[currentKind ?? rentalKind].label}</p>
              <h3 className="text-lg font-semibold">{number} · versão {current.version}</h3>
            </div>
            <StatusBadge {...CONTRACT_STATUS[current.status]} />
          </div>

          {current.template && !current.template.legal_reviewed && (
            <p className="flex items-start gap-2 rounded-lg bg-secondary p-3 text-xs text-muted-foreground">
              <Scale className="mt-0.5 size-4 shrink-0 text-signal" />
              Modelo de contrato ainda não marcado como revisado por advogado. Não é parecer jurídico: submeta o modelo à revisão
              antes do uso comercial.
            </p>
          )}

          {pending && currentKind && currentKind !== rentalKind && (
            <p role="alert" className="rounded-lg bg-warning/10 p-3 text-sm text-warning">
              A locação está marcada como &quot;{CONTRACT_KINDS[rentalKind].label}&quot;, mas esta versão usa o modelo &quot;{CONTRACT_KINDS[currentKind].label}&quot;. Gere uma nova versão.
            </p>
          )}

          {stale.length > 0 && (
            <div role="alert" className="grid gap-1 rounded-lg bg-warning/10 p-3 text-sm">
              <p className="font-semibold text-warning">Os dados mudaram desde a geração desta versão</p>
              <p className="text-muted-foreground">
                {stale.slice(0, 6).map((k) => (isContractField(k) ? CONTRACT_FIELDS[k].label : k)).join(', ')}{stale.length > 6 ? ` e mais ${stale.length - 6}` : ''}.
                {pending ? ' Gere uma nova versão antes de enviar.' : current.status === 'assinado' ? ' O contrato assinado continua valendo com os dados da assinatura.' : ''}
              </p>
            </div>
          )}

          <DetailList items={versionFacts(current)} />

          <div className="grid gap-2">
            {original && <DocLinks doc={original} label="PDF original gerado" />}
            {signed && <DocLinks doc={signed} label="PDF assinado" />}
          </div>

          {pending && (
            <div className="grid gap-2 rounded-lg border border-border p-3 text-sm">
              <p className="font-semibold">Assinatura pelo gov.br</p>
              <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
                <li>Envie o PDF ao motorista (WhatsApp ou outro meio).</li>
                <li>O motorista assina em <a href={GOVBR_SIGNER_URL} target="_blank" rel="noopener noreferrer" className="text-signal underline underline-offset-4">assinador.iti.br</a> com conta gov.br prata ou ouro.</li>
                <li>Ele devolve o PDF assinado; confira em <a href={GOVBR_VALIDATOR_URL} target="_blank" rel="noopener noreferrer" className="text-signal underline underline-offset-4">validar.iti.gov.br</a>.</li>
                <li>Registre o PDF assinado aqui. Só então o contrato passa a Assinado.</li>
              </ol>
              <p className="text-xs text-muted-foreground">Nunca peça a senha gov.br do motorista.</p>
            </div>
          )}

          {actions}
        </CardContent></Card>
      )}

      {older.length > 0 && (
        <Card><CardContent className="grid gap-3">
          <h3 className="text-sm font-semibold text-signal">Versões anteriores</h3>
          <ul className="grid gap-3">
            {older.map((v) => (
              <li key={v.id} className="grid gap-2 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">Versão {v.version}</p>
                  <StatusBadge {...CONTRACT_STATUS[v.status]} />
                </div>
                <DetailList items={versionFacts(v)} />
                {v.documents.map((d) => <DocLinks key={d.id} doc={d} label={d.kind === 'original' ? 'PDF original' : 'PDF assinado'} />)}
              </li>
            ))}
          </ul>
        </CardContent></Card>
      )}

      {contract && current && (current.messages?.length ?? 0) > 0 && (
        <Card><CardContent className="grid gap-2">
          <h3 className="text-sm font-semibold text-signal">Envios pelo WhatsApp (versão atual)</h3>
          <ul className="grid gap-1 text-sm">
            {current.messages.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((m) => (
              <li key={m.id} className="flex flex-wrap justify-between gap-2">
                <span>{formatDateTime(m.created_at)} · {formatPhone(m.to_phone)}</span>
                <span className={m.status === 'enviado' ? 'text-positive' : 'text-negative'}>
                  {m.status === 'enviado' ? 'Enviado' : `Falhou${m.error ? `: ${m.error.split(' (')[0]}` : ''}`}
                </span>
              </li>
            ))}
          </ul>
        </CardContent></Card>
      )}
    </div>
  )
}
