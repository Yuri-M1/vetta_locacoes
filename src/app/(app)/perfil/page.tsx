import type { Metadata } from 'next'
import { requireProfile } from '@/lib/auth/session'
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/auth/permissions'
import { PageHeader } from '@/components/layout/page-header'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { NewPasswordForm } from '@/modules/auth/new-password-form'
import { ProfileForm } from './profile-form'

export const metadata: Metadata = { title: 'Meu perfil' }

export default async function ProfilePage() {
  const profile = await requireProfile()
  return (
    <>
      <PageHeader title="Meu perfil" description={profile.email} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-semibold">Dados pessoais</CardTitle>
            <CardDescription>
              Papel: <span className="text-signal">{ROLE_LABELS[profile.role]}</span> — {ROLE_DESCRIPTIONS[profile.role]}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm fullName={profile.full_name} phone={profile.phone} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-semibold">Alterar senha</CardTitle>
            <CardDescription>Mínimo de 8 caracteres, com maiúsculas, minúsculas e números.</CardDescription>
          </CardHeader>
          <CardContent>
            <NewPasswordForm stayOnPage />
          </CardContent>
        </Card>
      </div>
    </>
  )
}
