import type { Metadata } from 'next'
import Link from 'next/link'
import { requirePlatformAdmin } from '@/lib/auth/session'
import { Logo } from '@/components/common/logo'
import { UserMenu } from '@/components/layout/user-menu'
import { AdminNav } from '@/components/platform/admin-nav'
import { getPlatformListingPendingCount } from '@/modules/platform/queries'

export const metadata: Metadata = { title: { default: 'Plataforma', template: '%s · Plataforma Rodatrampo' } }

/** Painel da plataforma: só administradores do Rodatrampo (platform_admins). */
export default async function AdminLayout({ children }: LayoutProps<'/admin'>) {
  const profile = await requirePlatformAdmin()
  const pendingListings = await getPlatformListingPendingCount()
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border bg-asphalt/90 pt-safe backdrop-blur supports-[backdrop-filter]:bg-asphalt/75">
        <div className="mx-auto flex h-(--header-height) max-w-6xl items-center justify-between gap-3 px-4 lg:px-8">
          <Link href="/admin" className="flex items-center gap-3" aria-label="Plataforma Rodatrampo — visão geral">
            <Logo className="h-8" priority />
            <span className="hidden rounded-full bg-signal/15 px-2 py-0.5 font-mono text-[0.65rem] tracking-widest text-signal uppercase sm:inline">Plataforma</span>
          </Link>
          <UserMenu name={profile.full_name} email={profile.email} roleLabel="Administração da plataforma" />
        </div>
        <AdminNav pendingListings={pendingListings} />
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-12 lg:px-8 lg:pt-8">{children}</main>
    </div>
  )
}
