'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { ArrowDown, ArrowUp, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { saveTemplateDraftAction } from './actions'
import { CONTRACT_FIELDS, templateHeading, unknownPlaceholders, type Clause, type TemplateLayout } from './template'

type Item = Clause & { key: number }

/** Editor do rascunho de modelo: nome, observações e cláusulas (com campos {{grupo.campo}}). */
export function TemplateEditor({ id, layout, initial }: {
  id: string
  layout: TemplateLayout
  initial: { name: string; notes: string | null; clauses: Clause[] }
}) {
  const router = useRouter()
  const [name, setName] = useState(initial.name)
  const [notes, setNotes] = useState(initial.notes ?? '')
  const [items, setItems] = useState<Item[]>(() => initial.clauses.map((c, i) => ({ ...c, key: i })))
  const [errors, setErrors] = useState<string[]>([])
  const [pending, startTransition] = useTransition()
  const unknown = unknownPlaceholders(items)

  const update = (key: number, patch: Partial<Clause>) => setItems((list) => list.map((c) => (c.key === key ? { ...c, ...patch } : c)))
  const move = (index: number, delta: number) => setItems((list) => {
    const next = [...list]
    const [item] = next.splice(index, 1)
    next.splice(index + delta, 0, item)
    return next
  })

  function save() {
    startTransition(async () => {
      const r = await saveTemplateDraftAction(id, { name, notes, clauses: items.map(({ title, text }) => ({ title, text })) })
      if (!r.ok) {
        setErrors(r.fieldErrors ? [...new Set(Object.values(r.fieldErrors).flat().filter((m): m is string => Boolean(m)))] : [r.error])
        toast.error(r.error)
        return
      }
      setErrors([])
      toast.success(r.message)
      router.refresh()
    })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem] lg:items-start">
      <div className="grid gap-4">
        <Card><CardContent className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="tpl-name">Nome do modelo</Label>
            <Input id="tpl-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="tpl-notes">Observações internas</Label>
            <Textarea id="tpl-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
          </div>
          {layout === 'secoes' && (
            <p className="rounded-lg bg-secondary p-3 text-xs text-muted-foreground">
              Modelo em seções: os títulos não recebem numeração automática — escreva a numeração no texto (1.1, 1.2…). Separe os itens
              com uma linha em branco; subitens (4.4.1) saem recuados. Uma seção sem título serve de preâmbulo. A Ficha de Descrição dos
              Veículos Locados é anexada automaticamente.
            </p>
          )}
        </CardContent></Card>

        {items.map((c, i) => (
          <Card key={c.key}><CardContent className="grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-signal">{layout === 'secoes' ? templateHeading(layout, i, c.title) : templateHeading(layout, i, c.title || '…')}</p>
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="icon" aria-label="Mover para cima" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Mover para baixo" disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remover cláusula ${i + 1}`} disabled={items.length === 1}
                  onClick={() => setItems((list) => list.filter((x) => x.key !== c.key))}><Trash2 /></Button>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`title-${c.key}`}>Título{layout === 'secoes' ? ' (opcional)' : ''}</Label>
              <Input id={`title-${c.key}`} value={c.title} onChange={(e) => update(c.key, { title: e.target.value })} maxLength={150} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`text-${c.key}`}>Texto</Label>
              <Textarea id={`text-${c.key}`} value={c.text} onChange={(e) => update(c.key, { text: e.target.value })} rows={6} maxLength={10000} className="font-[inherit] text-sm" />
            </div>
          </CardContent></Card>
        ))}

        <Button type="button" variant="outline" disabled={items.length >= 60}
          onClick={() => setItems((list) => [...list, { title: '', text: '', key: Math.max(0, ...list.map((x) => x.key)) + 1 }])}>
          <Plus /> Adicionar cláusula
        </Button>

        {(errors.length > 0 || unknown.length > 0) && (
          <ul role="alert" className="grid gap-1 rounded-lg bg-negative/10 p-3 text-sm text-negative">
            {unknown.length > 0 && <li>Campos desconhecidos: {unknown.map((k) => `{{${k}}}`).join(', ')}.</li>}
            {errors.map((m) => <li key={m}>{m}</li>)}
          </ul>
        )}
        <div className="sticky bottom-20 z-10 flex justify-end lg:bottom-4">
          <Button onClick={save} disabled={pending} className="shadow-card">
            {pending ? <Loader2 className="animate-spin" /> : <Save />} Salvar rascunho
          </Button>
        </div>
      </div>

      <Card className="lg:sticky lg:top-20"><CardContent className="grid gap-2">
        <h3 className="text-sm font-semibold text-signal">Campos disponíveis</h3>
        <p className="text-xs text-muted-foreground">Escreva o campo entre chaves duplas no texto. Ele é trocado pelos dados reais ao gerar o contrato.</p>
        <ul className="grid max-h-[60dvh] gap-1.5 overflow-y-auto pr-1 text-xs">
          {Object.entries(CONTRACT_FIELDS).map(([key, f]) => (
            <li key={key}>
              <code className="font-mono text-foreground">{`{{${key}}}`}</code>
              <span className="block text-muted-foreground">{f.label}</span>
            </li>
          ))}
        </ul>
      </CardContent></Card>
    </div>
  )
}
