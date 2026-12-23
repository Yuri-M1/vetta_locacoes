'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { LogOut, Menu, UserRound } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { DeveloperCredit } from '@/components/common/developer-credit'
import { cn } from '@/lib/utils'
import { isActivePath } from './nav-items'
import { NAV_ICONS, type ClientNavItem } from './nav-icon'

export function BottomNav({ items }: { items: ClientNavItem[] }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const primary = items.filter((i) => i.mobile === 'primary')
  const more = items.filter((i) => i.mobile === 'more')
  const moreActive = more.some((i) => isActivePath(pathname, i.href)) || isActivePath(pathname, '/perfil')

  return (
    <>
      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-asphalt/95 pb-safe backdrop-blur supports-[backdrop-filter]:bg-asphalt/85 lg:hidden"
      >
        <ul className="mx-auto flex h-(--bottom-nav-height) max-w-xl items-stretch">
          {primary.map((item) => {
            const Icon = NAV_ICONS[item.href]
            const active = isActivePath(pathname, item.href)
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex h-full flex-col items-center justify-center gap-1 text-[0.68rem] font-medium text-muted-foreground transition-colors',
                    active && 'text-signal',
                  )}
                >
                  <Icon className="size-[1.35rem]" aria-hidden strokeWidth={active ? 2.25 : 1.75} />
                  <span className="max-w-full truncate px-0.5">{item.label}</span>
                </Link>
              </li>
            )
          })}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={open}
              className={cn(
                'flex h-full w-full flex-col items-center justify-center gap-1 text-[0.68rem] font-medium text-muted-foreground',
                moreActive && 'text-signal',
              )}
            >
              <Menu className="size-[1.35rem]" aria-hidden strokeWidth={moreActive ? 2.25 : 1.75} />
              Mais
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl border-border pb-safe">
          <SheetHeader className="pb-0">
            <SheetTitle>Mais opções</SheetTitle>
            <SheetDescription className="sr-only">Outros módulos e opções da conta</SheetDescription>
          </SheetHeader>
          <ul className="grid grid-cols-3 gap-2 px-4">
            {more.map((item) => {
              const Icon = NAV_ICONS[item.href]
              const active = isActivePath(pathname, item.href)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      'flex aspect-square flex-col items-center justify-center gap-2 rounded-xl bg-secondary text-xs font-medium',
                      active && 'text-signal ring-1 ring-signal/50',
                    )}
                  >
                    <Icon className="size-6 text-signal" aria-hidden />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
          <div className="grid gap-1 px-4 pt-2 pb-4">
            <Link href="/perfil" onClick={() => setOpen(false)} className="flex h-12 items-center gap-3 rounded-lg px-3 text-sm hover:bg-secondary">
              <UserRound className="size-5 text-muted-foreground" aria-hidden /> Meu perfil
            </Link>
            <form action="/auth/sair" method="post">
              <button type="submit" className="flex h-12 w-full items-center gap-3 rounded-lg px-3 text-sm text-negative hover:bg-secondary">
                <LogOut className="size-5" aria-hidden /> Sair
              </button>
            </form>
            <DeveloperCredit className="px-3 pt-3" />
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
