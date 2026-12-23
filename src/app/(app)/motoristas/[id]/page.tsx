import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { MessageCircle, Pencil, Phone } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { createClient } from '@/lib/supabase/server'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { DeleteRecordButton } from '@/components/common/delete-record-button'
import { DetailList } from '@/components/common/detail-list'
import { DetailTabs } from '@/components/common/detail-tabs'
import { ExpiryBadge } from '@/components/common/expiry-badge'
import { HistoryTimeline, type HistoryEntry } from '@/components/common/history-timeline'
import { StatusBadge } from '@/components/common/status-badge'
import { MediaGallery } from '@/components/media/media-gallery'
import { DriverProfilePhoto } from '@/components/media/profile-photo'
import { formatCep } from '@/lib/br/cep'
import { formatCpf } from '@/lib/br/cpf'
import { formatDate, todayISO } from '@/lib/br/date'
import { formatPhone } from '@/lib/br/phone'
import { DRIVER_APPS, DRIVER_DOCUMENT_KINDS, DRIVER_STATUS, MARITAL_STATUS, type DriverApp } from '@/lib/labels'
import { firstParam } from '@/lib/search'
import { deleteDriverAction } from '@/modules/drivers/actions'
import { getAlertDays } from '@/modules/drivers/queries'
import { listRentalsFor } from '@/modules/rentals/queries'
import { RentalsTab } from '@/components/rentals/rentals-tab'
import { isOpenRental } from '@/lib/rentals'
import { presetRange, periodLabel } from '@/lib/periods'
import { FinanceSnapshot } from '@/components/finance/finance-snapshot'
import { ReceivableList } from '@/components/finance/receivable-list'
import { getFinanceSummary, listReceivables } from '@/modules/finance/queries'
import { getDriverContracts } from '@/modules/contracts/queries'
import { DriverContracts } from '@/components/contracts/driver-contracts'
import { whatsappStatus } from '@/lib/integrations/whatsapp'
import { getDriverConversation } from '@/modules/messages/queries'
import { DriverConversation } from '@/modules/messages/conversation'

export const metadata: Metadata = { title: 'Motorista' }

const REQUIRED_DOCS = ['foto_perfil', 'cnh_frente', 'cnh_verso', 'identidade', 'comprovante_residencia']

export default async function DriverPage({ params, searchParams }: PageProps<'/motoristas/[id]'>) {
  const profile = await requirePermission('drivers.manage')
  const { id } = await params
  const tab = firstParam((await searchParams).aba)
  const supabase = await createClient()

  const { data: driver } = await supabase.from('drivers').select('*').eq('id', id).is('deleted_at', null).maybeSingle()
  if (!driver) notFound()

  const canFinance = can(profile.role, 'finance.view')
  const finPeriod = { ...presetRange('12m', todayISO()), preset: '12m' as const }
  const canMessage = can(profile.role, 'messages.send')
  const [alertDays, { data: photo }, { data: history }, rentals, finance, openReceivables, contracts, conversation] = await Promise.all([
    getAlertDays(),
    supabase.from('driver_documents').select('thumb_path, storage_path').eq('driver_id', id).eq('kind', 'foto_perfil')
      .like('mime_type', 'image/%').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc('record_history', { p_entity: 'drivers', p_id: id }),
    listRentalsFor('driver_id', id),
    canFinance ? getFinanceSummary(finPeriod, { driverId: id }) : Promise.resolve(null),
    canFinance ? listReceivables({ filter: 'abertas', page: 1, driverId: id }) : Promise.resolve(null),
    getDriverContracts(id),
    canMessage ? getDriverConversation(id) : Promise.resolve(null),
  ])
  const photoUrl = photo
    ? (await supabase.storage.from('drivers').createSignedUrl(photo.thumb_path ?? photo.storage_path, 600)).data?.signedUrl
    : null

  const today = todayISO()
  const whatsapp = driver.whatsapp ?? driver.mobile_phone
  const address = [
    [driver.address_street, driver.address_number].filter(Boolean).join(', '),
    driver.address_complement,
    driver.address_district,
    [driver.address_city, driver.address_state].filter(Boolean).join('/'),
    driver.address_zip ? `CEP ${formatCep(driver.address_zip)}` : null,
  ].filter(Boolean).join(' · ')

  const dados = (
    <div className="grid gap-4">
      <Card><CardContent className="grid gap-4">
        <h3 className="text-sm font-semibold text-signal">Dados pessoais</h3>
        <DetailList items={[
          { label: 'CPF', value: formatCpf(driver.cpf), mono: true },
          { label: 'RG', value: [driver.rg, driver.rg_issuer].filter(Boolean).join(' · ') },
          { label: 'Nascimento', value: formatDate(driver.birth_date) },
          { label: 'Estado civil', value: driver.marital_status ? MARITAL_STATUS[driver.marital_status] : null },
          { label: 'E-mail', value: driver.email },
          { label: 'Celular', value: formatPhone(driver.mobile_phone) },
          { label: 'WhatsApp', value: formatPhone(driver.whatsapp) || 'Mesmo do celular' },
          { label: 'Endereço', value: address, wide: true },
        ]} />
      </CardContent></Card>
      <Card><CardContent className="grid gap-4">
        <h3 className="text-sm font-semibold text-signal">CNH</h3>
        <DetailList items={[
          { label: 'Número', value: driver.cnh_number, mono: true },
          { label: 'Categoria', value: driver.cnh_category },
          { label: 'Validade', value: <span className="flex flex-wrap items-center gap-2">{formatDate(driver.cnh_expiry_date)} <ExpiryBadge label="CNH" date={driver.cnh_expiry_date} today={today} alertDays={alertDays} /></span> },
          { label: 'EAR (atividade remunerada)', value: driver.cnh_ear ? 'Sim' : 'Não' },
        ]} />
      </CardContent></Card>
      <Card><CardContent className="grid gap-4">
        <h3 className="text-sm font-semibold text-signal">Profissional</h3>
        <DetailList items={[
          { label: 'Aplicativos', value: driver.apps.map((a) => DRIVER_APPS[a as DriverApp] ?? a).join(', ') },
          { label: 'Experiência', value: driver.experience_years !== null ? `${driver.experience_years} ${driver.experience_years === 1 ? 'ano' : 'anos'}` : null },
          { label: 'Situação', value: DRIVER_STATUS[driver.status].label },
          ...(driver.status_reason ? [{ label: 'Motivo', value: driver.status_reason, wide: true }] : []),
          { label: 'Observações', value: driver.notes, wide: true },
          { label: 'Cadastrado em', value: formatDate(driver.created_at) },
        ]} />
      </CardContent></Card>
    </div>
  )

  return (
    <>
      <Card className="mb-5">
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <DriverProfilePhoto driverId={driver.id} name={driver.full_name} photoUrl={photoUrl ?? null} />
            <div className="min-w-0">
              <p className="font-mono text-[0.68rem] tracking-[0.25em] text-signal uppercase">Motorista</p>
              <h1 className="text-xl leading-tight break-words">{driver.full_name}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <StatusBadge {...DRIVER_STATUS[driver.status]} />
                <ExpiryBadge label="CNH" date={driver.cnh_expiry_date} today={today} alertDays={alertDays} />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
            <Button asChild variant="outline"><a href={`tel:${driver.mobile_phone}`}><Phone /> Ligar</a></Button>
            <Button asChild variant="outline">
              <a href={`https://wa.me/${whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"><MessageCircle /> WhatsApp</a>
            </Button>
            <Button asChild><Link href={`/motoristas/${driver.id}/editar`}><Pencil /> Editar</Link></Button>
            {can(profile.role, 'records.delete') && (
              <DeleteRecordButton
                title="Excluir motorista?"
                description={`${driver.full_name} deixará de aparecer nas listas. O histórico e os documentos são preservados para auditoria.`}
                action={deleteDriverAction.bind(null, driver.id)}
                redirectTo="/motoristas"
              />
            )}
          </div>
        </CardContent>
      </Card>

      <DetailTabs
        initial={tab}
        tabs={[
          { value: 'dados', label: 'Dados', content: dados },
          {
            value: 'documentos',
            label: 'Documentos',
            content: (
              <MediaGallery
                target="driver_document"
                parentId={driver.id}
                kinds={DRIVER_DOCUMENT_KINDS}
                required={REQUIRED_DOCS}
                canDelete={can(profile.role, 'documents.delete')}
                latestPerKind
              />
            ),
          },
          { value: 'locacoes', label: 'Locações', content: (
            <RentalsTab
              rentals={rentals}
              hide="driver"
              newHref={`/locacoes/nova?motorista=${driver.id}`}
              canCreate={can(profile.role, 'rentals.manage') && !['bloqueado', 'inativo'].includes(driver.status) && !rentals.some((r) => isOpenRental(r.status))}
              emptyText="Este motorista ainda não alugou nenhum veículo."
            />
          ) },
          ...(finance && openReceivables ? [{ value: 'financeiro', label: 'Financeiro', content: (
            <div className="grid gap-4">
              <p className="text-sm text-muted-foreground">{periodLabel(finPeriod)}.</p>
              <FinanceSnapshot s={finance} title="Motorista" scope="driver" />
              <section>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold">Parcelas em aberto</h3>
                  {openReceivables.total > openReceivables.items.length && <span className="text-xs text-muted-foreground">{openReceivables.total} no total</span>}
                </div>
                {openReceivables.items.length
                  ? <ReceivableList items={openReceivables.items} today={todayISO()} hide="driver" />
                  : <p className="text-sm text-muted-foreground">Nenhuma parcela em aberto.</p>}
              </section>
            </div>
          ) }] : []),
          { value: 'contratos', label: 'Contratos', content: <DriverContracts items={contracts} /> },
          ...(conversation ? [{ value: 'mensagens', label: 'Mensagens', content: (
            <DriverConversation driverId={id} {...conversation} configured={whatsappStatus().configured} canSend={canMessage} />
          ) }] : []),
          { value: 'historico', label: 'Histórico', content: <HistoryTimeline entries={(history ?? []) as HistoryEntry[]} /> },
        ]}
      />
    </>
  )
}
