'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Logo } from '@/components/common/logo'
import { DeveloperCredit } from '@/components/common/developer-credit'
import { cn } from '@/lib/utils'
import { isActivePath } from './nav-items'
import { NAV_ICONS, type ClientNavItem } from './nav-icon'

export function Sidebar({ items }: { items: ClientNavItem[] }) {
  const pathname = usePathname()
  const groups = Array.from(new Set(items.map((i) => i.group)))

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
      <Link href="/dashboard" className="flex h-(--header-height) items-center px-6" aria-label="Rodatrampo — Painel">
        <Logo className="h-9" priority />
      </Link>
      <nav aria-label="Navegação principal" className="flex-1 overflow-y-auto px-3 py-4">
        {groups.map((group) => (
          <div key={group} className="mb-5">
            <p className="mb-1.5 px-3 font-mono text-[0.65rem] tracking-[0.2em] text-muted-foreground uppercase">{group}</p>
            <ul className="grid gap-0.5">
              {items
                .filter((i) => i.group === group)
                .map((item) => {
                  const Icon = NAV_ICONS[item.href]
                  const active = isActivePath(pathname, item.href)
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-foreground',
                          active && 'bg-sidebar-accent text-foreground',
                        )}
                      >
                        {active && <span className="absolute top-2 bottom-2 left-0 w-0.5 rounded-full bg-signal" aria-hidden />}
                        <Icon className={cn('size-[1.1rem]', active ? 'text-signal' : 'text-muted-foreground')} aria-hidden />
                        {item.label}
                      </Link>
                    </li>
                  )
                })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-sidebar-border px-6 py-4">
        <DeveloperCredit />
      </div>
    </aside>
  )
}
