'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { FormField } from '@/components/forms/form-field'
import { NativeSelect } from '@/components/forms/native-select'
import { SubmitButton } from '@/components/forms/submit-button'
import { ActionDialog } from '@/components/common/action-dialog'
import { deleteMessageTemplateAction, saveMessageTemplateAction } from './actions'
import { MESSAGE_VARIABLE_KEYS, MESSAGE_VARIABLES, placeholderNumbers, previewMessage, templateBodyProblem } from './variables'

type Initial = { label: string; meta_name: string; language: string; category: string; body: string; variables: string[]; active: boolean }

const EMPTY: Initial = { label: '', meta_name: '', language: 'pt_BR', category: 'utilidade', body: '', variables: [], active: true }

/** Modelo de mensagem: ao salvar, o servidor confere com a Meta e, se ainda não existir lá, envia para aprovação. */
export function MessageTemplateForm({ id, initial = EMPTY }: { id: string | null; initial?: Initial }) {
  const router = useRouter()
  const [v, setV] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [pending, startTransition] = useTransition()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const nums = placeholderNumbers(v.body)
  // Uma origem por variável do texto; mantém as escolhas já feitas ao editar o texto.
  const variables = nums.map((_, i) => v.variables[i] ?? '')
  const problem = v.body.trim() ? templateBodyProblem(v.body, variables.map((x) => x || 'livre')) : null
  const set = <K extends keyof Initial>(key: K, value: Initial[K]) => setV((s) => ({ ...s, [key]: value }))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      const r = await saveMessageTemplateAction(id, { ...v, variables })
      if (!r.ok) {
        const fe: Record<string, string | undefined> = {}
        for (const [k, msgs] of Object.entries(r.fieldErrors ?? {})) fe[k.startsWith('variables') ? 'variables' : k] = msgs?.[0]
        setErrors(fe)
        toast.error(r.error)
        return
      }
      setErrors({})
      toast.success(r.message)
      router.push('/mensagens/modelos')
      router.refresh()
    })
  }

  return (
    <>
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1fr_20rem] lg:items-start" noValidate>
      <Card><CardContent className="grid gap-4 sm:grid-cols-2">
        <FormField id="label" label="Nome para a equipe" required error={errors.label} className="sm:col-span-2">
          <Input value={v.label} onChange={(e) => set('label', e.target.value)} maxLength={80} placeholder="Ex.: Lembrete de vencimento" />
        </FormField>
        <FormField id="meta_name" label="Nome do modelo na Meta" required error={errors.meta_name}
          hint="Letras minúsculas, números e _ (ex.: lembrete_vencimento). Se já existir no WhatsApp Manager, use o mesmo nome.">
          <Input value={v.meta_name} onChange={(e) => set('meta_name', e.target.value.toLowerCase().replace(/\s+/g, '_'))} maxLength={512}
            autoCapitalize="none" autoCorrect="off" spellCheck={false} className="font-mono" />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField id="language" label="Idioma" required error={errors.language}>
            <Input value={v.language} onChange={(e) => set('language', e.target.value)} maxLength={5} className="font-mono" />
          </FormField>
          <FormField id="category" label="Categoria" required error={errors.category}>
            <NativeSelect value={v.category} onChange={(e) => set('category', e.target.value)}>
              <option value="utilidade">Utilidade</option>
              <option value="marketing">Marketing</option>
            </NativeSelect>
          </FormField>
        </div>
        <FormField id="body" label="Texto do modelo" required error={errors.body ?? problem ?? undefined} className="sm:col-span-2"
          hint="Use {{1}}, {{2}}... para os dados de cada motorista. A Meta não aceita variável no início ou no fim do texto. Se o modelo já existir na Meta, copie o texto igual.">
          <Textarea value={v.body} onChange={(e) => set('body', e.target.value)} rows={6} maxLength={1024} />
        </FormField>

        {nums.length > 0 && (
          <fieldset className="grid gap-3 sm:col-span-2">
            <legend className="mb-1 text-sm font-medium">Origem de cada variável</legend>
            {nums.map((n, i) => (
              <FormField key={n} id={`var-${n}`} label={`{{${n}}}`}>
                <NativeSelect value={variables[i]} onChange={(e) => {
                  const next = [...variables]
                  next[i] = e.target.value
                  set('variables', next)
                }}>
                  <option value="" disabled>Escolha…</option>
                  {MESSAGE_VARIABLE_KEYS.map((k) => <option key={k} value={k}>{MESSAGE_VARIABLES[k].label}</option>)}
                </NativeSelect>
              </FormField>
            ))}
            {errors.variables && <p role="alert" className="text-xs text-negative">{errors.variables}</p>}
          </fieldset>
        )}

        <label htmlFor="active" className="flex items-center gap-3 text-sm sm:col-span-2">
          <Switch id="active" checked={v.active} onCheckedChange={(c) => set('active', c)} />
          Disponível para novos disparos
        </label>
      </CardContent></Card>

      <div className="grid gap-4 lg:sticky lg:top-20">
        <Card><CardContent className="grid gap-2">
          <p className="text-sm font-semibold">Prévia</p>
          <p className="rounded-lg rounded-tl-none bg-secondary p-3 text-sm whitespace-pre-wrap">
            {v.body.trim() ? previewMessage(v.body, variables) : <span className="text-muted-foreground">O texto aparece aqui.</span>}
          </p>
          <p className="text-xs text-muted-foreground">
            Ao salvar, o sistema confere o modelo na Meta: se ainda não existir, envia para aprovação; se existir, o texto precisa
            ser igual. O modelo só pode ser enviado depois de aprovado pela Meta.
          </p>
        </CardContent></Card>
        <div className="flex flex-wrap gap-2">
          <SubmitButton pending={pending}><Save /> Salvar modelo</SubmitButton>
          {id && (
            <Button type="button" variant="ghost" className="text-negative" onClick={() => setConfirmDelete(true)}><Trash2 /> Excluir</Button>
          )}
        </div>
      </div>
    </form>

      {confirmDelete && id && (
        <ActionDialog title="Excluir modelo" submitLabel="Excluir" destructive onClose={() => setConfirmDelete(false)}
          description="O modelo será excluído deste sistema (não é apagado na Meta). Modelos já usados em disparos não podem ser excluídos: desative-os."
          redirectTo="/mensagens/modelos" action={() => deleteMessageTemplateAction(id)}>
          {null}
        </ActionDialog>
      )}
    </>
  )
}
