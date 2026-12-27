import type { Metadata } from 'next'
import { PageHeader } from '@/components/layout/page-header'
import { PlatformSettingsForm } from '@/components/platform/platform-settings-form'
import { getPlatformSettings } from '@/modules/platform/queries'

export const metadata: Metadata = { title: 'Configurações' }

export default async function PlatformSettingsPage() {
  const settings = await getPlatformSettings()
  return (
    <>
      <PageHeader eyebrow="Plataforma" title="Configurações comerciais"
        description="Preço, teste gratuito, tolerância de atraso e como as locadoras pagam a mensalidade." />
      <PlatformSettingsForm settings={settings} />
    </>
  )
}
