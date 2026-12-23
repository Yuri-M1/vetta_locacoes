'use client'

import { useMemo, useRef, useState, useTransition } from 'react'
import { Loader2, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/forms/native-select'
import { formatBRL } from '@/lib/br/money'
import type { FipeOption, FipePrice } from '@/lib/integrations/fipe'
import { FIPE_CATEGORIES, type FipeCategory } from '@/lib/labels'
import { fipeBrandsAction, fipeModelsAction, fipePriceAction, fipeYearsAction } from './actions'
import { matchesAllWords, splitBrandQuery } from './format'

export type FipeSelection = { vehicle_model: string; model_year: string; fipe_value: number; fipe_code: string; fipe_reference: string }

const MAX_OPTIONS = 300

/**
 * Busca do valor na tabela FIPE: marca → modelo → ano. Parte do modelo e do ano já digitados.
 * A tabela (carros, motos ou caminhões) vem do tipo de veículo; troque a `key` para recomeçar.
 */
export function FipeLookup({ category, typedModel, typedYear, onApply }: {
  category: FipeCategory
  typedModel: string
  typedYear: string
  onApply: (s: FipeSelection) => void
}) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [brands, setBrands] = useState<FipeOption[]>([])
  const [brand, setBrand] = useState('')
  const [models, setModels] = useState<FipeOption[]>([])
  const [filter, setFilter] = useState('')
  const [model, setModel] = useState('')
  const [years, setYears] = useState<FipeOption[]>([])
  const [year, setYear] = useState('')
  const [price, setPrice] = useState<FipePrice | null>(null)
  const [pending, startTransition] = useTransition()
  const seq = useRef(0)

  const filtered = useMemo(() => models.filter((m) => matchesAllWords(m.name, filter)), [models, filter])

  function run<T>(task: () => Promise<{ ok: true; data?: T } | { ok: false; error: string }>, done: (data: T) => void) {
    const id = ++seq.current
    setError(null)
    startTransition(async () => {
      const result = await task()
      if (id !== seq.current) return
      if (!result.ok) setError(result.error)
      else if (result.data !== undefined) done(result.data)
    })
  }

  function loadModels(code: string, query: string) {
    setBrand(code)
    setModels([])
    setModel('')
    setYears([])
    setYear('')
    setPrice(null)
    setFilter(query)
    if (code) {
      run(() => fipeModelsAction(category, code), (list: FipeOption[]) => {
        setModels(list)
        pickSingle(list, query, code)
      })
    }
  }

  /** Um único modelo com as palavras buscadas: já seleciona. */
  function pickSingle(list: FipeOption[], query: string, brandCode = brand) {
    if (!query.trim()) return
    const matches = list.filter((m) => matchesAllWords(m.name, query))
    if (matches.length === 1) loadYears(matches[0].code, brandCode)
  }

  function loadYears(code: string, brandCode = brand) {
    setModel(code)
    setYears([])
    setYear('')
    setPrice(null)
    if (code) {
      run(() => fipeYearsAction(category, brandCode, code), (list: FipeOption[]) => {
        setYears(list)
        const match = typedYear && list.find((y) => y.name.startsWith(typedYear))
        if (match) loadPrice(code, match.code, brandCode)
      })
    }
  }

  function loadPrice(modelCode: string, code: string, brandCode = brand) {
    setYear(code)
    setPrice(null)
    if (code) run(() => fipePriceAction(category, brandCode, modelCode, code), setPrice)
  }

  // Ao abrir: carrega as marcas e reconhece a marca digitada no modelo ("Toyota Corolla" → Toyota).
  function openPanel() {
    setOpen(true)
    if (brands.length) return
    run(() => fipeBrandsAction(category), (list: FipeOption[]) => {
      setBrands(list)
      const guess = splitBrandQuery(typedModel, list)
      if (guess.brand) loadModels(guess.brand, guess.query)
      else setFilter(guess.query)
    })
  }

  function apply() {
    if (!price) return
    const yearValue = price.zeroKm ? String(new Date().getFullYear()) : String(price.modelYear || typedYear)
    onApply({
      vehicle_model: `${price.brand} ${price.model}`.replace(/\s+/g, ' ').trim().slice(0, 150),
      model_year: yearValue,
      fipe_value: price.price,
      fipe_code: price.codeFipe,
      fipe_reference: price.referenceMonth,
    })
    setOpen(false)
  }

  if (!open) {
    return (
      <div className="sm:col-span-2">
        <Button type="button" variant="outline" onClick={openPanel}>
          <Search aria-hidden /> Buscar valor na tabela FIPE
        </Button>
        <p className="mt-1.5 text-xs text-muted-foreground">Consulta a tabela FIPE de {FIPE_CATEGORIES[category].toLowerCase()} na internet a partir do modelo e do ano. Também é possível digitar o valor.</p>
      </div>
    )
  }

  return (
    <section aria-label="Busca na tabela FIPE" className="grid gap-3 rounded-xl bg-secondary/40 p-4 ring-1 ring-foreground/10 sm:col-span-2">
      <header className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Tabela FIPE · {FIPE_CATEGORIES[category]}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)} aria-label="Fechar a busca na tabela FIPE"><X aria-hidden /></Button>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="fipe-brand">Marca</Label>
          <NativeSelect id="fipe-brand" value={brand} onChange={(e) => loadModels(e.target.value, filter)} disabled={!brands.length}>
            <option value="">{brands.length ? 'Selecione a marca' : 'Carregando marcas…'}</option>
            {brands.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </NativeSelect>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="fipe-filter">Buscar modelo</Label>
          <Input id="fipe-filter" value={filter} onChange={(e) => { setFilter(e.target.value); setModel(''); setYears([]); setYear(''); setPrice(null); pickSingle(models, e.target.value) }}
            placeholder="Ex.: corolla xei" autoComplete="off" />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="fipe-model">Modelo {models.length > 0 && <span className="font-normal text-muted-foreground">({filtered.length} de {models.length})</span>}</Label>
          <NativeSelect id="fipe-model" value={model} onChange={(e) => loadYears(e.target.value)} disabled={!brand || !models.length}>
            <option value="">{!brand ? 'Selecione a marca primeiro' : !models.length ? 'Carregando modelos…' : filtered.length ? 'Selecione o modelo' : 'Nenhum modelo com essas palavras'}</option>
            {filtered.slice(0, MAX_OPTIONS).map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
          </NativeSelect>
          {filtered.length > MAX_OPTIONS && <p className="text-xs text-muted-foreground">Mostrando {MAX_OPTIONS} modelos. Digite mais palavras na busca.</p>}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="fipe-year">Ano e combustível</Label>
          <NativeSelect id="fipe-year" value={year} onChange={(e) => loadPrice(model, e.target.value)} disabled={!model || !years.length}>
            <option value="">{!model ? 'Selecione o modelo primeiro' : !years.length ? 'Carregando anos…' : 'Selecione o ano'}</option>
            {years.map((y) => <option key={y.code} value={y.code}>{y.name.replace(/^32000/, 'Zero km')}</option>)}
          </NativeSelect>
        </div>
        <div className="flex items-end" aria-live="polite">
          {pending && <span className="inline-flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden /> Consultando…</span>}
          {!pending && price && (
            <p className="text-sm">
              <span className="block font-mono text-lg font-semibold tabular-nums">{formatBRL(price.price)}</span>
              <span className="block text-xs text-muted-foreground">FIPE {price.codeFipe} · referência {price.referenceMonth}</span>
            </p>
          )}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-negative">{error}</p>}
      <div className="flex justify-end">
        <Button type="button" onClick={apply} disabled={!price || pending}>Usar modelo, ano e valor FIPE</Button>
      </div>
    </section>
  )
}
