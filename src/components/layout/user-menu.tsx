'use client'

import Link from 'next/link'
import { initials } from '@/lib/initials'
import { LogOut, UserRound } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

/** Iniciais do primeiro e do último nome, ignorando partículas e sufixos como "(DEMO)". */
export function UserMenu({ name, email, roleLabel }: { name: string; email: string; roleLabel: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label="Menu da conta">
        <Avatar className="size-9 ring-1 ring-signal/40">
          <AvatarFallback className="bg-secondary text-xs font-semibold text-signal">{initials(name)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="grid gap-0.5">
          <span className="truncate text-sm font-semibold text-foreground">{name}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{email}</span>
          <span className="mt-1 font-mono text-[0.65rem] tracking-widest text-signal uppercase">{roleLabel}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="h-10">
          <Link href="/perfil"><UserRound /> Meu perfil</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action="/auth/sair" method="post">
          <DropdownMenuItem asChild className="h-10 w-full text-negative focus:text-negative">
            <button type="submit"><LogOut /> Sair</button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
