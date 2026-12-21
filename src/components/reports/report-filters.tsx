'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Loader2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/forms/native-select'
import { PERIOD_PRESETS } from '@/lib/periods'
import { REPORT_SITUATIONS, REPORT_TYPES, type ReportType } from '@/modules/reports/types'

type Option = { value: string; label: string }
type Values = {
  relatorio: ReportType; periodo: string; de: string; ate: string
  veiculo: string; motorista: string; locacao: string; categoria: string; situacao: string
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}

/** Filtros do relatório. Mostra só os filtros aceitos pelo tipo escolhido e grava tudo na URL. */
export function ReportFilters({ initial, vehicles, drivers, categories }: {
  initial: Values
  vehicles: Option[]
  drivers: Option[]
  categories: { maintenance: Option[]; expense: Option[] }
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [v, setV] = useState(initial)
  const allowed = REPORT_TYPES[v.relatorio].filters as readonly string[]
  const situations = REPORT_SITUATIONS[v.relatorio] ?? []
  const set = (k: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV((s) => ({ ...s, [k]: e.target.value }))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const sp = new URLSearchParams({ relatorio: v.relatorio, periodo: v.periodo })
    if (v.periodo === 'personalizado') {
      if (v.de) sp.set('de', v.de)
      if (v.ate) sp.set('ate', v.ate)
    }
    if (allowed.includes('veiculo') && v.veiculo) sp.set('veiculo', v.veiculo)
    if (allowed.includes('motorista') && v.motorista) sp.set('motorista', v.motorista)
    if (allowed.includes('locacao') && v.locacao.trim()) sp.set('locacao', v.locacao.trim())
    if (allowed.includes('categoria') && v.categoria) sp.set('categoria', v.categoria)
    if (allowed.includes('situacao') && v.situacao && situations.some((s) => s.value === v.situacao)) sp.set('situacao', v.situacao)
    startTransition(() => router.push(`/relatorios?${sp}`, { scroll: false }))
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 sm:grid-cols-2 lg:grid-cols-4">
      <div className="sm:col-span-2">
        <Field id="relatorio" label="Relatório">
          <NativeSelect id="relatorio" value={v.relatorio} onChange={(e) => setV((s) => ({ ...s, relatorio: e.target.value as ReportType, situacao: '' }))}>
            {Object.entries(REPORT_TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
          </NativeSelect>
        </Field>
      </div>
      <Field id="periodo" label="Período">
        <NativeSelect id="periodo" value={v.periodo} onChange={set('periodo')}>
          {PERIOD_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </NativeSelect>
      </Field>
      {v.periodo === 'personalizado' ? (
        <div className="grid grid-cols-2 gap-2">
          <Field id="de" label="De"><Input id="de" type="date" value={v.de} onChange={set('de')} /></Field>
          <Field id="ate" label="Até"><Input id="ate" type="date" value={v.ate} onChange={set('ate')} /></Field>
        </div>
      ) : <div className="hidden lg:block" />}
      {allowed.includes('veiculo') && (
        <Field id="veiculo" label="Veículo">
          <NativeSelect id="veiculo" value={v.veiculo} onChange={set('veiculo')}>
            <option value="">Todos</option>
            {vehicles.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </NativeSelect>
        </Field>
      )}
      {allowed.includes('motorista') && (
        <Field id="motorista" label="Motorista">
          <NativeSelect id="motorista" value={v.motorista} onChange={set('motorista')}>
            <option value="">Todos</option>
            {drivers.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </NativeSelect>
        </Field>
      )}
      {allowed.includes('locacao') && (
        <Field id="locacao" label="Nº da locação">
          <Input id="locacao" inputMode="numeric" placeholder="Ex.: 12" value={v.locacao} onChange={set('locacao')} />
        </Field>
      )}
      {allowed.includes('categoria') && (
        <Field id="categoria" label="Categoria">
          <NativeSelect id="categoria" value={v.categoria} onChange={set('categoria')}>
            <option value="">Todas</option>
            <optgroup label="Manutenção">
              {categories.maintenance.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </optgroup>
            <optgroup label="Despesas operacionais">
              {categories.expense.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </optgroup>
          </NativeSelect>
        </Field>
      )}
      {allowed.includes('situacao') && situations.length > 0 && (
        <Field id="situacao" label="Situação">
          <NativeSelect id="situacao" value={v.situacao} onChange={set('situacao')}>
            <option value="">Todas</option>
            {situations.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </NativeSelect>
        </Field>
      )}
      <div className="flex items-end sm:col-span-2 lg:col-span-4 lg:justify-end">
        <Button type="submit" disabled={pending} className="w-full lg:w-auto">
          {pending ? <Loader2 className="animate-spin" /> : <Search />} Gerar relatório
        </Button>
      </div>
    </form>
  )
}
