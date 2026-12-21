import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { ModulePending } from '@/components/common/module-pending'

export const metadata: Metadata = { title: 'Vistorias' }

export default async function Page() {
  await requirePermission('rentals.manage')
  return (
    <ModulePending
      title="Vistorias"
      description="Vistorias de entrega e devolução pelo celular."
      phase={7}
      scope={[
        'Fotos guiadas pela câmera do celular',
        'Quilometragem, combustível e acessórios',
        'Comparação entre vistoria inicial e final',
        'Relatório PDF da vistoria',
      ]}
    />
  )
}
