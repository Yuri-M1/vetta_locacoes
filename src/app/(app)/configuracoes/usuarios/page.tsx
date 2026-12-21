import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/layout/page-header'
import { CreateUserDialog } from './create-user-dialog'
import { UserCard } from './user-card'

export const metadata: Metadata = { title: 'Usuários e permissões' }

export default async function UsersPage() {
  const me = await requirePermission('settings.users')
  const supabase = await createClient()
  const { data: users, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, role, active, created_at')
    .order('active', { ascending: false })
    .order('full_name')
  if (error) throw error

  return (
    <>
      <PageHeader
        eyebrow="Configurações"
        title="Usuários e permissões"
        description="Quem acessa o sistema e o que cada pessoa pode fazer."
        actions={<CreateUserDialog />}
      />
      <ul className="grid gap-3 md:grid-cols-2">
        {users.map((user) => (
          <li key={user.id}>
            <UserCard user={user} isSelf={user.id === me.id} />
          </li>
        ))}
      </ul>
    </>
  )
}
