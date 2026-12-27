import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { CompanyForm } from './company-form'
import { LogoUploader } from './logo-uploader'

export const metadata: Metadata = { title: 'Dados da empresa' }

export default async function CompanySettingsPage() {
  const me = await requirePermission('settings.company')
  const supabase = await createClient()
  const { data: settings, error } = await supabase.from('company_settings').select('*').eq('id', 1).single()
  if (error || !settings) throw new Error('Configurações da empresa não encontradas.')

  const logoUrl = settings.logo_path ? supabase.storage.from('branding').getPublicUrl(settings.logo_path).data.publicUrl : null

  return (
    <>
      <PageHeader
        eyebrow="Configurações"
        title="Dados da empresa"
        description="Usados automaticamente em contratos, recibos e documentos gerados pelo sistema."
      />
      <div className="grid gap-4">
        <LogoUploader logoUrl={logoUrl} tenantId={me.tenant_id ?? ''} />
        <CompanyForm settings={settings} />
      </div>
    </>
  )
}
