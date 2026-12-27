'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

const ITEMS = [
  { href: '/admin', label: 'Visão geral', exact: true },
  { href: '/admin/locadoras', label: 'Locadoras' },
  { href: '/admin/configuracoes', label: 'Configurações' },
] as const

export function AdminNav() {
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
          </Link>
        )
      })}
    </nav>
  )
}
