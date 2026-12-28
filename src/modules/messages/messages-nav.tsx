'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

/** Submenu de mensagens (rola na horizontal no celular). */
export function MessagesNav({ showTemplates, showAutomation }: { showTemplates: boolean; showAutomation: boolean }) {
  const pathname = usePathname()
  const items = [
    { href: '/mensagens', label: 'Nova mensagem', exact: true },
    { href: '/mensagens/programadas', label: 'Programadas' },
    { href: '/mensagens/historico', label: 'Histórico' },
    ...(showAutomation ? [{ href: '/mensagens/cobranca', label: 'Cobrança automática' }] : []),
    ...(showTemplates ? [{ href: '/mensagens/modelos', label: 'Modelos' }] : []),
  ]
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`))
  return (
    <nav aria-label="Seções de mensagens" className="-mx-4 mb-5 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex w-max gap-1 rounded-xl bg-secondary/60 p-1">
        {items.map((item) => (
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
