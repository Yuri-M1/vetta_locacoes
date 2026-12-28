'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/forms/form-field'
import { PasswordInput } from '@/components/forms/password-input'
import { SubmitButton } from '@/components/forms/submit-button'
import { ActionDialog } from '@/components/common/action-dialog'
import { connectAsaasAction, disconnectAsaasAction } from './actions'

/** Formulário da chave da API (a chave vai direto para o servidor; nunca é mostrada de volta). */
export function AsaasConnectForm({ reconnect }: { reconnect: boolean }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [apiKey, setApiKey] = useState('')
  const [error, setError] = useState<string>()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      const r = await connectAsaasAction({ api_key: apiKey })
      if (!r.ok) {
        setError(r.fieldErrors?.api_key?.[0] ?? r.error)
        toast.error(r.error)
        return
      }
      setError(undefined)
      setApiKey('')
      toast.success(r.message)
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-3" data-testid="asaas-connect-form">
      <FormField id="api_key" label={reconnect ? 'Nova chave da API do Asaas' : 'Chave da API do Asaas'} required error={error}
        hint="No Asaas: Integrações > Chaves de API > Gerar chave. Começa com $aact_prod_ (produção) ou $aact_hmlg_ (sandbox).">
        <PasswordInput id="api_key" name="api_key" value={apiKey} onChange={(e) => setApiKey(e.target.value)}
          autoComplete="off" spellCheck={false} placeholder="$aact_prod_…" />
      </FormField>
      <SubmitButton pending={pending} className="w-full sm:w-fit">{reconnect ? 'Trocar a chave' : 'Conectar o Asaas'}</SubmitButton>
    </form>
  )
}

export function AsaasDisconnectButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} className="w-full sm:w-fit">Desconectar</Button>
      {open && (
        <ActionDialog title="Desconectar o Asaas" submitLabel="Desconectar" destructive onClose={() => setOpen(false)}
          description="As cobranças pendentes são canceladas no Asaas e a chave é apagada. As próximas mensagens voltam a usar o Pix da chave cadastrada em Dados da empresa (sem baixa automática)."
          action={() => disconnectAsaasAction()}>
          <p className="text-sm text-muted-foreground">Pagamentos já recebidos continuam registrados no financeiro.</p>
        </ActionDialog>
      )}
    </>
  )
}
