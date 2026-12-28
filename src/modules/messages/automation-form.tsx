'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/forms/form-field'
import { NativeSelect } from '@/components/forms/native-select'
import { SubmitButton } from '@/components/forms/submit-button'
import { saveOverdueAutomationAction } from './actions'
import { sendMomentText } from './automation'
import { previewMessage, usesPixButton } from './variables'
import type { OverdueAutomation, TemplateOption } from './queries'

export function AutomationForm({ templates, automation, hasPix }: {
  templates: TemplateOption[]
  automation: OverdueAutomation | null
  hasPix: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const suggested = templates.find((t) => t.meta_name === 'lembrete_de_parcela_vencida')
  const [templateId, setTemplateId] = useState(automation?.template_id ?? suggested?.id ?? '')
  const [hours, setHours] = useState(String(automation?.hours_after ?? 10))
  const [active, setActive] = useState(automation?.active ?? false)

  const template = templates.find((t) => t.id === templateId)
  const h = Number(hours)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      const r = await saveOverdueAutomationAction({ template_id: templateId, hours_after: hours, active })
      if (!r.ok) {
        const fe: Record<string, string | undefined> = {}
        for (const [k, msgs] of Object.entries(r.fieldErrors ?? {})) fe[k] = msgs?.[0]
        setErrors(fe)
        toast.error(r.error)
        return
      }
      setErrors({})
      toast.success(r.message)
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="grid max-w-2xl gap-4" data-testid="automation-form">
      <Card><CardContent className="grid gap-4">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--signal)]" checked={active} onChange={(e) => setActive(e.target.checked)}
            data-testid="automation-active" />
          <span>
            <span className="font-medium">Cobrar automaticamente as parcelas vencidas</span>
            <span className="block text-muted-foreground">Uma mensagem por parcela, só se ela continuar em aberto (sem pagamento registrado).</span>
          </span>
        </label>

        <FormField id="template" label="Modelo da mensagem" required error={errors.template_id}
          hint="Modelos só com campos do sistema (sem texto livre). O Pix copia e cola e o valor atualizado entram sozinhos.">
          <NativeSelect value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            <option value="">Escolha um modelo</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>{t.label}{t.notice ? ' (aguardando a Meta)' : ''}</option>
            ))}
          </NativeSelect>
        </FormField>

        <FormField id="hours" label="Horas depois da meia-noite do vencimento" required error={errors.hours_after}
          hint={Number.isInteger(h) && h >= 0 && h <= 720 ? `Com ${h} h, a mensagem sai ${sendMomentText(h)} (horário de Brasília).` : 'De 0 a 720 horas.'}>
          <Input type="number" inputMode="numeric" min={0} max={720} step={1} value={hours} onChange={(e) => setHours(e.target.value)} className="max-w-32" />
        </FormField>

        {template && usesPixButton(template.variables) && !hasPix && (
          <p role="alert" className="rounded-lg bg-warning/10 p-3 text-sm text-warning ring-1 ring-warning/30">
            A locadora não tem chave Pix cadastrada: as cobranças não serão enviadas até cadastrar em Configurações &gt; Empresa.
          </p>
        )}
        {template?.notice && <p className="text-sm text-warning">{template.notice}</p>}

        <SubmitButton pending={pending} className="w-full sm:w-fit">Salvar</SubmitButton>
      </CardContent></Card>

      {template && (
        <Card><CardContent className="grid gap-2">
          <p className="text-sm font-medium">Prévia (valores de exemplo)</p>
          <p className="rounded-lg bg-secondary/60 p-3 text-sm break-words whitespace-pre-wrap" data-testid="automation-preview">
            {previewMessage(template.body, template.variables)}
          </p>
          {usesPixButton(template.variables) && (
            <p className="text-xs text-muted-foreground">Com o botão “Copiar código Pix”: o motorista toca, copia o código e cola no app do banco.</p>
          )}
        </CardContent></Card>
      )}
    </form>
  )
}
