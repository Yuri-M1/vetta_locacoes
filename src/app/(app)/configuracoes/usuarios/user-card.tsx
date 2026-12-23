'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { NativeSelect } from '@/components/forms/native-select'
import { ROLE_DESCRIPTIONS, ROLE_LABELS, type AppRole } from '@/lib/auth/permissions'
import { formatDate } from '@/lib/br/date'
import { setUserActiveAction, updateUserRoleAction } from '@/modules/users/actions'

type User = { id: string; full_name: string; email: string; role: AppRole; active: boolean; created_at: string }

export function UserCard({ user, isSelf }: { user: User; isSelf: boolean }) {
  const [pending, startTransition] = useTransition()
  const [confirmOpen, setConfirmOpen] = useState(false)

  function changeRole(role: string) {
    startTransition(async () => {
      const result = await updateUserRoleAction(user.id, role)
      if (result.ok) toast.success(result.message)
      else toast.error(result.error)
    })
  }

  function toggleActive() {
    startTransition(async () => {
      const result = await setUserActiveAction(user.id, !user.active)
      setConfirmOpen(false)
      if (result.ok) toast.success(result.message)
      else toast.error(result.error)
    })
  }

  return (
    <Card className={user.active ? '' : 'opacity-70'}>
      <CardContent className="grid gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">
              {user.full_name} {isSelf && <span className="text-xs font-normal text-muted-foreground">(você)</span>}
            </p>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            <p className="mt-1 text-xs text-muted-foreground">Desde {formatDate(user.created_at)}</p>
          </div>
          <Badge variant={user.active ? 'secondary' : 'destructive'} className="shrink-0">
            {user.active ? 'Ativo' : 'Inativo'}
          </Badge>
        </div>

        {isSelf ? (
          <p className="text-sm">
            <span className="font-mono text-xs tracking-widest text-signal uppercase">{ROLE_LABELS[user.role]}</span>
          </p>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="sr-only" htmlFor={`role-${user.id}`}>Papel de {user.full_name}</label>
            <NativeSelect
              id={`role-${user.id}`}
              defaultValue={user.role}
              disabled={pending || !user.active}
              onChange={(e) => changeRole(e.target.value)}
              title={ROLE_DESCRIPTIONS[user.role]}
            >
              {(Object.keys(ROLE_LABELS) as AppRole[]).map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </NativeSelect>
            <Button
              type="button"
              variant={user.active ? 'destructive' : 'outline'}
              disabled={pending}
              onClick={() => setConfirmOpen(true)}
              className="shrink-0"
            >
              {user.active ? 'Desativar' : 'Reativar'}
            </Button>
          </div>
        )}
      </CardContent>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{user.active ? 'Desativar acesso?' : 'Reativar acesso?'}</DialogTitle>
            <DialogDescription>
              {user.active
                ? `${user.full_name} perderá o acesso ao sistema imediatamente. O histórico e os registros feitos por este usuário são preservados.`
                : `${user.full_name} voltará a acessar o sistema com o papel ${ROLE_LABELS[user.role]}.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancelar</Button>
            </DialogClose>
            <Button variant={user.active ? 'destructive' : 'default'} disabled={pending} onClick={toggleActive}>
              {user.active ? 'Desativar' : 'Reativar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
