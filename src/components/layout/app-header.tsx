import Link from 'next/link'
import { Logo } from '@/components/common/logo'
import { UserMenu } from './user-menu'

export function AppHeader({ name, email, roleLabel }: { name: string; email: string; roleLabel: string }) {
  return (
    <header className="sticky top-0 z-30 print:hidden border-b border-border bg-vetta-navy/90 pt-safe backdrop-blur supports-[backdrop-filter]:bg-vetta-navy/75">
      <div className="flex h-(--header-height) items-center justify-between px-4 lg:px-8">
        <Link href="/dashboard" className="lg:hidden" aria-label="Vetta — Painel">
          <Logo className="h-8" priority />
        </Link>
        <div className="hidden lg:block" />
        <UserMenu name={name} email={email} roleLabel={roleLabel} />
      </div>
    </header>
  )
}
