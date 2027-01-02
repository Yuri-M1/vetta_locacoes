import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { ExternalLink, FileText, Mail, MessageCircle, UserCheck, UserPlus } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { DetailList } from '@/components/common/detail-list'
import { StatusBadge } from '@/components/common/status-badge'
import { formatCpf } from '@/lib/br/cpf'
import { formatDateTime } from '@/lib/br/date'
import { formatPhone } from '@/lib/br/phone'
import { DRIVER_LEAD_STATUS, LEAD_FILE_KINDS, type LeadFileKind } from '@/lib/labels'
import { appsLabel, experienceLabel, workHours, yesNoLabel } from '@/modules/driver-leads/format'
import { getDriverLead } from '@/modules/driver-leads/queries'
import { LeadDecisionPanel } from '@/modules/driver-leads/decision-panel'

export const metadata: Metadata = { title: 'Motorista interessado' }

const wa = (phone: string) => `https://wa.me/${phone.replace(/\D/g, '')}`

export default async function DriverLeadPage({ params }: PageProps<'/motoristas/interessados/[id]'>) {
  await requirePermission('drivers.leads')
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const result = await getDriverLead(id)
  if (!result) notFound()
  const { lead: l, files, decidedBy, driver } = result
  const utm = Object.entries((l.utm ?? {}) as Record<string, string>)

  return (
    <>
      <PageHeader
        eyebrow="Motorista interessado"
        title={l.full_name}
        description={`${l.vehicle_label} · enviado em ${formatDateTime(l.submitted_at)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><a href={wa(l.whatsapp)} target="_blank" rel="noopener noreferrer"><MessageCircle /> WhatsApp</a></Button>
            <Button asChild variant="outline"><a href={`mailto:${l.email}`}><Mail /> E-mail</a></Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="grid gap-4">
          <Card><CardContent className="grid gap-4">
            <h3 className="text-sm font-semibold text-signal">Dados pessoais</h3>
            <DetailList items={[
              { label: 'Nome completo', value: l.full_name, wide: true },
              { label: 'CPF', value: formatCpf(l.cpf), mono: true },
              { label: 'RG', value: l.rg, mono: true },
              { label: 'WhatsApp', value: formatPhone(l.whatsapp) },
              { label: 'E-mail', value: l.email },
              { label: 'Instagram', value: l.instagram ? <a className="text-signal hover:underline" href={`https://instagram.com/${l.instagram}`} target="_blank" rel="noopener noreferrer">@{l.instagram}</a> : null },
            ]} />
          </CardContent></Card>

          <Card><CardContent className="grid gap-4">
            <h3 className="text-sm font-semibold text-signal">Endereços</h3>
            <DetailList items={[
              { label: 'Moradia', value: l.home_address, wide: true },
              { label: 'Pernoite do carro', value: l.parking_same_as_home ? 'Mesmo endereço de moradia' : l.parking_address, wide: true },
            ]} />
          </CardContent></Card>

          <Card><CardContent className="grid gap-4">
            <h3 className="text-sm font-semibold text-signal">Rotina de trabalho</h3>
            <DetailList items={[
              { label: 'KMs por dia', value: `${l.km_per_day.toLocaleString('pt-BR')} km`, mono: true },
              { label: 'Horário', value: workHours(l.work_start, l.work_end) },
              { label: 'Aplicativos', value: appsLabel(l.apps) },
              { label: 'Tempo de aplicativo', value: experienceLabel(l.app_experience) },
              { label: 'Categoria Black', value: yesNoLabel(l.black_category) },
              { label: 'Faz particular', value: yesNoLabel(l.private_rides) },
              { label: 'Possui garagem', value: yesNoLabel(l.has_garage) },
              { label: 'Arca com caução e aluguel', value: yesNoLabel(l.can_afford) },
              { label: 'Experiência com elétrico', value: yesNoLabel(l.ev_experience) },
              { label: 'Outra atividade', value: l.other_occupation ? `Sim: ${l.other_occupation_detail ?? ''}` : 'Não', wide: true },
              { label: 'Modelo de interesse', value: l.model_interest, wide: true },
            ]} />
          </CardContent></Card>

          <Card><CardContent className="grid gap-4">
            <h3 className="text-sm font-semibold text-signal">Contatos de referência</h3>
            <ul className="grid gap-3 sm:grid-cols-2">
              {[
                { name: l.ref1_name, phone: l.ref1_phone, relation: l.ref1_relation },
                { name: l.ref2_name, phone: l.ref2_phone, relation: l.ref2_relation },
              ].map((r, i) => (
                <li key={i} className="rounded-lg bg-secondary/50 p-3 text-sm">
                  <p className="font-semibold">{r.name}</p>
                  <p className="text-muted-foreground">{r.relation ?? 'Relação não informada'}</p>
                  <a href={wa(r.phone)} target="_blank" rel="noopener noreferrer" className="font-mono text-signal hover:underline">{formatPhone(r.phone)}</a>
                </li>
              ))}
            </ul>
          </CardContent></Card>

          <Card><CardContent className="grid gap-4">
            <h3 className="text-sm font-semibold text-signal">Documentos</h3>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="lead-files">
              {files.map((f) => (
                <li key={f.id} className="min-w-0">
                  <a href={f.url ?? '#'} target="_blank" rel="noopener noreferrer" className="group grid gap-1.5">
                    {f.mime_type.startsWith('image/') && f.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={f.url} alt={LEAD_FILE_KINDS[f.kind as LeadFileKind] ?? f.kind} loading="lazy"
                        className="aspect-[4/3] w-full rounded-lg bg-secondary object-cover ring-1 ring-foreground/10 group-hover:ring-signal" />
                    ) : (
                      <span className="flex aspect-[4/3] w-full items-center justify-center rounded-lg bg-secondary ring-1 ring-foreground/10 group-hover:ring-signal">
                        <FileText className="size-8 text-muted-foreground" aria-hidden />
                      </span>
                    )}
                    <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                      {LEAD_FILE_KINDS[f.kind as LeadFileKind] ?? f.kind} <ExternalLink className="size-3 shrink-0" aria-hidden />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">Os links dos documentos valem por 10 minutos. Recarregue a página para gerar novos.</p>
          </CardContent></Card>

          <Card><CardContent className="grid gap-4">
            <h3 className="text-sm font-semibold text-signal">Consentimento e origem</h3>
            <DetailList items={[
              { label: 'Autorização (LGPD)', value: `${l.consent_text} (aceito em ${formatDateTime(l.consent_at)})`, wide: true },
              { label: 'Origem do link', value: utm.length ? utm.map(([k, v]) => `${k}=${v}`).join(' · ') : 'Link direto', wide: true },
            ]} />
          </CardContent></Card>
        </div>

        <div className="grid gap-4 lg:sticky lg:top-4">
          <Card><CardContent className="grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-signal">Análise</h3>
              <StatusBadge {...DRIVER_LEAD_STATUS[l.status]} />
            </div>
            {l.decided_at && (
              <p className="text-xs text-muted-foreground">
                {l.status === 'aprovado' ? 'Aprovado' : 'Reprovado'} em {formatDateTime(l.decided_at)}{decidedBy ? ` por ${decidedBy}` : ''}.
                {' '}{l.decision_sent_at ? `Motorista avisado por e-mail em ${formatDateTime(l.decision_sent_at)}.` : 'O e-mail ao motorista ainda não saiu.'}
              </p>
            )}
            {l.decision_note && <p className="rounded-lg bg-secondary/60 p-3 text-sm whitespace-pre-line">{l.decision_note}</p>}
            <LeadDecisionPanel leadId={l.id} status={l.status} canResend={Boolean(l.decided_at) && !l.decision_sent_at} />
          </CardContent></Card>

          {l.status === 'aprovado' && (
            <Card><CardContent className="grid gap-3">
              <h3 className="text-sm font-semibold text-signal">Próximo passo</h3>
              {driver ? (
                <Button asChild variant="outline"><Link href={`/motoristas/${driver.id}`}><UserCheck /> Ver motorista cadastrado</Link></Button>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">Cadastre como motorista para fazer a locação. Os dados vêm preenchidos; complete a data de nascimento e a CNH.</p>
                  <Button asChild><Link href={`/motoristas/novo?interessado=${l.id}`}><UserPlus /> Cadastrar como motorista</Link></Button>
                </>
              )}
            </CardContent></Card>
          )}
        </div>
      </div>
    </>
  )
}
