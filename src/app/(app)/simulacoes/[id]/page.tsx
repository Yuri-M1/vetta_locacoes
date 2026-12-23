import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Copy, Pencil } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/layout/page-header'
import { DetailList } from '@/components/common/detail-list'
import { DeleteRecordButton } from '@/components/common/delete-record-button'
import { formatDateTime } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { SIMULATION_COST_FREQUENCIES } from '@/lib/labels'
import { deleteSimulationAction } from '@/modules/simulations/actions'
import { formatPercent } from '@/modules/simulations/format'
import { getSimulation } from '@/modules/simulations/queries'
import { PaybackChart } from '@/modules/simulations/simulation-charts'
import { SIMULATION_ASSUMPTIONS, SimulationStatement, SimulationStats, SimulationThresholds } from '@/modules/simulations/simulation-summary'

export const metadata: Metadata = { title: 'Simulação de locação' }

export default async function SimulationPage({ params }: PageProps<'/simulacoes/[id]'>) {
  await requirePermission('simulations.manage')
  const { id } = await params
  const data = await getSimulation(id)
  if (!data) notFound()
  const { simulation: s, metrics, projection } = data
  const author = (s as { author?: { full_name: string | null } | null }).author

  return (
    <>
      <PageHeader eyebrow={`Simulação nº ${s.number}`} title={`${s.vehicle_model} ${s.model_year}`}
        description={`${s.vehicle_types?.name ? `${s.vehicle_types.name} · ` : ''}${s.app_category} · compra ${formatBRL(s.purchase_price)} · aluguel ${formatBRL(s.weekly_rent)} por semana`}
        actions={
          <>
            <Button asChild variant="outline"><Link href={`/simulacoes/nova?de=${s.id}`}><Copy /> Duplicar</Link></Button>
            <Button asChild><Link href={`/simulacoes/${s.id}/editar`}><Pencil /> Editar</Link></Button>
            <DeleteRecordButton title="Excluir simulação?" description="A simulação será apagada. Esta ação não pode ser desfeita."
              action={deleteSimulationAction.bind(null, s.id)} redirectTo="/simulacoes" />
          </>
        } />

      {metrics ? (
        <div className="grid gap-6">
          <SimulationStats metrics={metrics} />

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Card>
              <CardHeader><CardTitle className="text-base font-semibold">Demonstrativo</CardTitle></CardHeader>
              <CardContent><SimulationStatement metrics={metrics} /></CardContent>
            </Card>
            <div className="grid content-start gap-6">
              <PaybackChart data={projection} payback={metrics.payback_months} rate={metrics.benchmark_rate ?? 0} />
              <Card>
                <CardHeader><CardTitle className="text-base font-semibold">Referências para negociar</CardTitle></CardHeader>
                <CardContent><SimulationThresholds metrics={metrics} weeklyRent={Number(s.weekly_rent)} /></CardContent>
              </Card>
            </div>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base font-semibold">Premissas</CardTitle></CardHeader>
            <CardContent className="grid gap-4">
              <DetailList items={[
                { label: 'Tipo de veículo', value: s.vehicle_types?.name },
                { label: 'Modelo', value: `${s.vehicle_model} ${s.model_year}` },
                { label: 'Categoria no app ou uso', value: s.app_category },
                { label: 'Valor FIPE', value: `${formatBRL(s.fipe_value)}${s.fipe_code ? ` (FIPE ${s.fipe_code}${s.fipe_reference ? `, ${s.fipe_reference}` : ''})` : ''}`, mono: true },
                { label: 'Valor real de compra', value: formatBRL(s.purchase_price), mono: true },
                { label: 'Aluguel semanal', value: formatBRL(s.weekly_rent), mono: true },
                { label: 'Dias parados por mês', value: Number(s.idle_days_month).toLocaleString('pt-BR') },
                { label: 'IPVA (ano)', value: formatBRL(s.ipva_annual), mono: true },
                { label: 'Licenciamento (ano)', value: formatBRL(s.licensing_annual), mono: true },
                { label: 'Seguro veicular (ano)', value: formatBRL(s.insurance_annual), mono: true },
                { label: 'Rastreador e bloqueador (ano)', value: formatBRL(s.tracker_annual), mono: true },
                { label: 'Troca de óleo (ano)', value: formatBRL(s.oil_annual), mono: true },
                { label: 'Suspensão (ano)', value: formatBRL(s.suspension_annual), mono: true },
                { label: 'Pneus (ano)', value: formatBRL(s.tires_annual), mono: true },
                ...s.costs.map((c) => ({
                  label: `${c.label} (${SIMULATION_COST_FREQUENCIES[c.frequency].toLowerCase()})`,
                  value: c.frequency === 'percentual' ? formatPercent(c.amount) : formatBRL(c.amount),
                  mono: true,
                })),
                { label: 'Aplicação de comparação', value: `${formatPercent(Number(s.benchmark_rate))} ao mês` },
                ...(s.notes ? [{ label: 'Observações', value: s.notes, wide: true }] : []),
                { label: 'Criada', value: `${formatDateTime(s.created_at)}${author?.full_name ? ` por ${author.full_name}` : ''}`, wide: true },
              ]} />
              <p className="text-xs text-muted-foreground">{SIMULATION_ASSUMPTIONS}</p>
            </CardContent>
          </Card>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Não foi possível calcular esta simulação.</p>
      )}
    </>
  )
}
