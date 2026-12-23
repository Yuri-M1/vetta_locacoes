'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { FormField } from '@/components/forms/form-field'
import { FormSection } from '@/components/forms/form-section'
import { MaskedInput } from '@/components/forms/masked-input'
import { NativeSelect } from '@/components/forms/native-select'
import { SubmitButton } from '@/components/forms/submit-button'
import { applyFieldErrors } from '@/lib/forms'
import { maskMoneyInput, parseBRL, toMoneyInput } from '@/lib/br/money'
import { FIPE_CATEGORY_BY_KIND, SIMULATION_COST_FREQUENCIES } from '@/lib/labels'
import type { VehicleTypeOption } from '@/modules/vehicle-types/types'
import { simulationSchema, type SimulationData, type SimulationInput } from '@/schemas/simulations'
import { previewSimulationAction, saveSimulationAction } from './actions'
import { FipeLookup } from './fipe-lookup'
import { SIMULATION_ASSUMPTIONS, SimulationStatement, SimulationStats, WealthPreview } from './simulation-summary'
import type { SimulationMetrics } from './types'

type Props = { simulationId?: string; defaults: SimulationInput; types: VehicleTypeOption[] }

type MoneyKey = 'ipva_annual' | 'licensing_annual' | 'insurance_annual' | 'tracker_annual' | 'oil_annual' | 'suspension_annual' | 'tires_annual'

const TAXES: { key: MoneyKey; label: string; hint?: string }[] = [
  { key: 'ipva_annual', label: 'IPVA (por ano)' },
  { key: 'licensing_annual', label: 'Licenciamento (por ano)' },
]
const MAINTENANCE: { key: MoneyKey; label: string; hint?: string }[] = [
  { key: 'insurance_annual', label: 'Seguro veicular (por ano)' },
  { key: 'tracker_annual', label: 'Rastreador e bloqueador (por ano)' },
  { key: 'oil_annual', label: 'Troca de óleo (por ano)', hint: 'Estimativa do gasto em um ano.' },
  { key: 'suspension_annual', label: 'Suspensão (por ano)', hint: 'Estimativa do gasto em um ano.' },
  { key: 'tires_annual', label: 'Pneus (por ano)', hint: 'Estimativa do gasto em um ano.' },
]

/** Exemplos conforme a categoria base do tipo escolhido. */
const EXAMPLES = {
  carro: { model: 'Toyota Corolla XEi 2.0', use: 'Ex.: Uber Black, Comfort, 99 Pop.' },
  moto: { model: 'Honda CG 160 Fan', use: 'Ex.: iFood, Uber Moto, Lalamove.' },
  utilitario: { model: 'Fiat Fiorino Endurance 1.4', use: 'Ex.: Mercado Livre, Lalamove, Loggi.' },
  caminhao: { model: 'Hyundai HR 2.5 TCI', use: 'Ex.: entregas e fretes.' },
} as const

/** Simulação de locação: dados do veículo, despesas e aluguel, com o resultado calculado no banco a cada alteração. */
export function SimulationForm({ simulationId, defaults, types }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const form = useForm<SimulationInput, unknown, SimulationData>({ resolver: zodResolver(simulationSchema), defaultValues: defaults, mode: 'onBlur' })
  const { register, control, setValue, formState: { errors } } = form
  const costs = useFieldArray({ control, name: 'other_costs' })
  const err = (k: keyof SimulationInput) => errors[k]?.message as string | undefined
  const values = useWatch({ control })
  const [preview, setPreview] = useState<SimulationMetrics | null>(null)
  const [calculating, setCalculating] = useState(false)
  const seq = useRef(0)
  const editing = Boolean(simulationId)
  const baseKind = types.find((t) => t.id === values.vehicle_type_id)?.base_kind ?? 'carro'
  const ex = EXAMPLES[baseKind]
  const fipeCategory = FIPE_CATEGORY_BY_KIND[baseKind]

  // Prévia: cálculo oficial no banco, 400 ms depois da última digitação.
  const snapshot = JSON.stringify(values)
  useEffect(() => {
    const id = ++seq.current
    const timer = setTimeout(async () => {
      setCalculating(true)
      const result = await previewSimulationAction(JSON.parse(snapshot) as Partial<SimulationInput>)
      if (id !== seq.current) return
      setCalculating(false)
      if (result.ok && result.data) setPreview(result.data)
    }, 400)
    return () => clearTimeout(timer)
  }, [snapshot])

  const onSubmit = form.handleSubmit(() =>
    startTransition(async () => {
      const result = await saveSimulationAction(simulationId ?? null, form.getValues())
      if (!result.ok) {
        applyFieldErrors(result, form.setError)
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      router.push(`/simulacoes/${simulationId ?? result.data?.id ?? ''}`)
      router.refresh()
    }),
  )

  const fipe = parseBRL(values.fipe_value ?? '')
  const purchase = parseBRL(values.purchase_price ?? '')
  const fipeHint = values.fipe_code ? `FIPE ${values.fipe_code}${values.fipe_reference ? ` · referência ${values.fipe_reference}` : ''}` : undefined
  const purchaseHint = fipe && purchase
    ? purchase < fipe ? `${(((fipe - purchase) / fipe) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% abaixo da FIPE.`
      : purchase > fipe ? `${(((purchase - fipe) / fipe) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% acima da FIPE.` : 'Igual à FIPE.'
    : 'Investimento considerado no payback e na rentabilidade.'

  const money = (k: MoneyKey, label: string, hint?: string) => (
    <FormField key={k} id={k} label={label} error={err(k)} hint={hint}>
      <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register(k)} />
    </FormField>
  )

  return (
    <form onSubmit={onSubmit} noValidate className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="grid min-w-0 gap-4">
        <FormSection title="Veículo" description="Tipo, modelo, ano e valores de compra. O valor FIPE pode ser buscado na internet.">
          <FormField id="vehicle_type_id" label="Tipo de veículo" required error={err('vehicle_type_id')} className="sm:col-span-2">
            <NativeSelect {...register('vehicle_type_id')}>
              <option value="">Selecione</option>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}{t.active ? '' : ' (inativo)'}</option>)}
            </NativeSelect>
          </FormField>
          <FormField id="vehicle_model" label="Modelo do veículo" required error={err('vehicle_model')} className="sm:col-span-2">
            <Input maxLength={150} placeholder={`Ex.: ${ex.model}`} {...register('vehicle_model')} />
          </FormField>
          <FormField id="model_year" label="Ano (modelo)" required error={err('model_year')}>
            <Input inputMode="numeric" maxLength={4} placeholder="Ex.: 2023" {...register('model_year')} />
          </FormField>
          <FormField id="app_category" label="Categoria no app ou uso" required error={err('app_category')} hint={ex.use}>
            <Input maxLength={80} {...register('app_category')} />
          </FormField>
          <FipeLookup key={fipeCategory} category={fipeCategory} typedModel={values.vehicle_model ?? ''} typedYear={values.model_year ?? ''}
            onApply={(s) => {
              const opts = { shouldDirty: true, shouldValidate: true }
              setValue('vehicle_model', s.vehicle_model, opts)
              setValue('model_year', s.model_year, opts)
              setValue('fipe_value', toMoneyInput(s.fipe_value), opts)
              setValue('fipe_code', s.fipe_code, { shouldDirty: true })
              setValue('fipe_reference', s.fipe_reference, { shouldDirty: true })
              toast.success('Modelo, ano e valor FIPE preenchidos.')
            }} />
          <FormField id="fipe_value" label="Valor FIPE (R$)" required error={err('fipe_value')} hint={fipeHint}>
            <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('fipe_value', {
              onChange: () => { setValue('fipe_code', ''); setValue('fipe_reference', '') },
            })} />
          </FormField>
          <FormField id="purchase_price" label="Valor real de compra (R$)" required error={err('purchase_price')} hint={purchaseHint}>
            <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('purchase_price')} />
          </FormField>
        </FormSection>

        <FormSection title="Impostos e taxas" description="Valores pagos uma vez por ano.">
          {TAXES.map((f) => money(f.key, f.label, f.hint))}
        </FormSection>

        <FormSection title="Despesas de manutenção" description="Valores anuais; entram no cálculo por 1/12 ao mês.">
          {MAINTENANCE.map((f) => money(f.key, f.label, f.hint))}
        </FormSection>

        <Card>
          <CardHeader>
            <CardTitle className="text-base font-semibold">Outras despesas</CardTitle>
            <p className="text-sm text-muted-foreground">Ex.: fundo de reserva (10% do aluguel), lavagem, documentação. Por mês, por ano ou percentual do aluguel recebido.</p>
          </CardHeader>
          <CardContent className="grid gap-3">
            {costs.fields.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma outra despesa.</p>}
            {costs.fields.map((field, i) => {
              const e = errors.other_costs?.[i]
              const frequency = values.other_costs?.[i]?.frequency
              return (
                <fieldset key={field.id} className="grid gap-3 rounded-lg bg-secondary/40 p-3 sm:grid-cols-[minmax(0,1fr)_9rem_9rem_auto] sm:items-start">
                  <legend className="sr-only">Outra despesa {i + 1}</legend>
                  <FormField id={`other_costs.${i}.label`} label="Descrição" required error={e?.label?.message}>
                    <Input maxLength={80} placeholder="Ex.: Fundo de reserva" {...register(`other_costs.${i}.label`)} />
                  </FormField>
                  <FormField id={`other_costs.${i}.frequency`} label="Periodicidade" required error={e?.frequency?.message}>
                    <NativeSelect {...register(`other_costs.${i}.frequency`, { onChange: () => setValue(`other_costs.${i}.amount`, '') })}>
                      {Object.entries(SIMULATION_COST_FREQUENCIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </NativeSelect>
                  </FormField>
                  <FormField id={`other_costs.${i}.amount`} label={frequency === 'percentual' ? 'Percentual (%)' : 'Valor (R$)'} required error={e?.amount?.message}>
                    {frequency === 'percentual'
                      ? <Input inputMode="decimal" placeholder="Ex.: 10" maxLength={6} {...register(`other_costs.${i}.amount`)} />
                      : <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register(`other_costs.${i}.amount`)} />}
                  </FormField>
                  <Button type="button" variant="ghost" className="sm:mt-6" onClick={() => costs.remove(i)} aria-label={`Remover a despesa ${i + 1}`}>
                    <Trash2 aria-hidden />
                  </Button>
                </fieldset>
              )
            })}
            {errors.other_costs?.message && <p role="alert" className="text-xs text-negative">{errors.other_costs.message}</p>}
            {errors.other_costs?.root?.message && <p role="alert" className="text-xs text-negative">{errors.other_costs.root.message}</p>}
            {costs.fields.length < 20 && (
              <div>
                <Button type="button" variant="outline" onClick={() => costs.append({ label: '', amount: '', frequency: 'mensal' })}>
                  <Plus aria-hidden /> Adicionar despesa
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <FormSection title="Aluguel" description="Receita e margem de dias sem locação.">
          <FormField id="weekly_rent" label="Aluguel semanal (R$)" required error={err('weekly_rent')}>
            <MaskedInput mask={maskMoneyInput} inputMode="decimal" placeholder="0,00" {...register('weekly_rent')} />
          </FormField>
          <FormField id="idle_days_month" label="Dias parados por mês" required error={err('idle_days_month')}
            hint="Margem para os períodos em que o veículo fica sem locação.">
            <Input inputMode="decimal" maxLength={4} {...register('idle_days_month')} />
          </FormField>
          <FormField id="benchmark_rate" label="Aplicação de comparação (% ao mês)" required error={err('benchmark_rate')}
            hint="Ex.: CDB a 1% ao mês. O resultado mostra se o veículo rende mais ou menos que ela.">
            <Input inputMode="decimal" maxLength={5} {...register('benchmark_rate')} />
          </FormField>
          <FormField id="depreciation_annual_pct" label="Desvalorização do veículo (% ao ano)" required error={err('depreciation_annual_pct')}
            hint="Quanto o veículo perde de valor por ano. Entra na comparação do patrimônio (veículo + aluguel) com a aplicação.">
            <Input inputMode="decimal" maxLength={5} {...register('depreciation_annual_pct')} />
          </FormField>
          <FormField id="notes" label="Observações" error={err('notes')} className="sm:col-span-2">
            <Textarea rows={3} maxLength={2000} {...register('notes')} />
          </FormField>
        </FormSection>
      </div>

      <aside className="grid gap-3 lg:sticky lg:top-20" aria-label="Resultado da simulação">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2 text-base font-semibold">
              Resultado
              {calculating && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Calculando" />}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4" aria-live="polite">
            {preview && (preview.revenue_month ?? 0) > 0 && (purchase ?? 0) > 0 ? (
              <>
                <SimulationStats metrics={preview} compact />
                <WealthPreview metrics={preview} />
                <details className="group">
                  <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">Ver demonstrativo</summary>
                  <div className="mt-2"><SimulationStatement metrics={preview} /></div>
                </details>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Informe o valor de compra e o aluguel semanal para ver o lucro, a rentabilidade e o payback.</p>
            )}
            <p className="text-xs text-muted-foreground">{SIMULATION_ASSUMPTIONS}</p>
          </CardContent>
        </Card>
        <SubmitButton pending={pending} className="w-full">{editing ? 'Salvar alterações' : 'Salvar simulação'}</SubmitButton>
      </aside>
    </form>
  )
}
