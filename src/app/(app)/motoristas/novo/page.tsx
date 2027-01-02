import type { Metadata } from 'next'
import { z } from 'zod'
import { requirePermission } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { createClient } from '@/lib/supabase/server'
import { firstParam } from '@/lib/search'
import { PageHeader } from '@/components/layout/page-header'
import { DriverForm } from '@/modules/drivers/driver-form'
import { EMPTY_DRIVER } from '@/modules/drivers/form-values'
import { leadToDriverForm, type DriverLeadRow } from '@/modules/driver-leads/format'

export const metadata: Metadata = { title: 'Novo motorista' }

export default async function NewDriverPage({ searchParams }: PageProps<'/motoristas/novo'>) {
  const profile = await requirePermission('drivers.manage')
  // ?interessado={id}: cadastro a partir do motorista interessado aprovado (dados pré-preenchidos).
  const leadId = firstParam((await searchParams).interessado)
  let lead: DriverLeadRow | null = null
  if (leadId && z.uuid().safeParse(leadId).success && can(profile.role, 'drivers.leads')) {
    const supabase = await createClient()
    const { data } = await supabase.from('driver_leads').select('*').eq('id', leadId).eq('status', 'aprovado').is('driver_id', null).maybeSingle()
    lead = data
  }
  return (
    <>
      <PageHeader
        eyebrow="Motoristas"
        title="Novo motorista"
        description={lead
          ? 'Dados do cadastro do interessado já preenchidos. Complete a data de nascimento e a CNH; os documentos enviados por ele continuam na página do interessado.'
          : 'As fotos dos documentos são enviadas logo após o cadastro.'}
      />
      <DriverForm defaults={lead ? leadToDriverForm(lead) : EMPTY_DRIVER} leadId={lead?.id} />
    </>
  )
}
