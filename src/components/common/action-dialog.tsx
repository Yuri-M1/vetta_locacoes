'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import type { ActionResult } from '@/lib/actions'

/** Campo simples de diálogo (rótulo ligado ao id = name). */
export function DialogField({ name, label, required, hint, children }: { name: string; label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={name}>{label}{required && <span className="text-signal" aria-hidden> *</span>}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** Diálogo com formulário que chama uma Server Action, mostra erros e atualiza a página ao concluir. */
export function ActionDialog({ title, description, submitLabel, destructive, onClose, action, children, extra, redirectTo }: {
  title: string
  description?: string
  submitLabel: string
  destructive?: boolean
  onClose: () => void
  action: (fd: FormData) => Promise<ActionResult<unknown>>
  children: React.ReactNode
  extra?: React.ReactNode
  /** Navega para este endereço ao concluir (ex.: o registro deixou de existir). */
  redirectTo?: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [errors, setErrors] = useState<string[]>([])

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      const r = await action(fd)
      if (!r.ok) {
        setErrors(r.fieldErrors ? Object.values(r.fieldErrors).flat().filter((m): m is string => Boolean(m)) : [r.error])
        toast.error(r.error)
        return
      }
      toast.success(r.message)
      onClose()
      if (redirectTo) router.push(redirectTo)
      router.refresh()
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4">
          {children}
          {extra}
          {errors.length > 0 && (
            <ul role="alert" className="grid gap-1 rounded-lg bg-negative/10 p-3 text-sm text-negative">
              {errors.map((m) => <li key={m}>{m}</li>)}
            </ul>
          )}
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline">Voltar</Button></DialogClose>
            <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
