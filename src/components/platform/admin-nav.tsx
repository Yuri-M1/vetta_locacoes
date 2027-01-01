'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

const ITEMS = [
  { href: '/admin', label: 'Visão geral', exact: true },
  { href: '/admin/locadoras', label: 'Locadoras' },
  { href: '/admin/anuncios', label: 'Anúncios' },
  { href: '/admin/configuracoes', label: 'Configurações' },
] as const

export function AdminNav({ pendingListings = 0 }: { pendingListings?: number }) {
  const pathname = usePathname()
  return (
    <nav aria-label="Painel da plataforma" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 lg:px-6">
      {ITEMS.map((item) => {
        const active = 'exact' in item && item.exact ? pathname === item.href : pathname.startsWith(item.href)
        return (
          <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}
            className={cn('shrink-0 border-b-2 px-3 py-2.5 text-sm transition-colors',
              active ? 'border-signal font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {item.label}
            {item.href === '/admin/anuncios' && pendingListings > 0 && (
              <span className="ml-1.5 rounded-full bg-signal px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold text-asphalt" aria-label={`${pendingListings} para aprovar`}>{pendingListings}</span>
            )}
          </Link>
        )
      })}
    </nav>
  )
}
