'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

const ITEMS = [
  { href: '/financeiro', label: 'Visão geral', exact: true },
  { href: '/financeiro/receber', label: 'A receber' },
  { href: '/financeiro/recebimentos', label: 'Recebimentos' },
  { href: '/financeiro/despesas', label: 'Despesas' },
  { href: '/financeiro/caucoes', label: 'Cauções' },
  { href: '/financeiro/previsao', label: 'Previsão' },
]

/** Submenu do financeiro (rola na horizontal no celular). */
export function FinanceNav() {
  const pathname = usePathname()
  const active = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`) || (href === '/financeiro/receber' && pathname.startsWith('/financeiro/parcelas'))
  return (
    <nav aria-label="Seções do financeiro" className="-mx-4 mb-5 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex w-max gap-1 rounded-xl bg-secondary/60 p-1">
        {ITEMS.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active(item.href, item.exact) ? 'page' : undefined}
              className={cn(
                'flex h-10 items-center rounded-lg px-3.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground',
                active(item.href, item.exact) && 'bg-card text-foreground shadow-card',
              )}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
