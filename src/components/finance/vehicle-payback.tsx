import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StatCard } from '@/components/finance/stat-card'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatRentalNumber } from '@/lib/rentals'
import type { VehiclePayback } from '@/modules/finance/queries'

const months = (n: number | null | undefined) => {
  if (n == null) return ''
  if (n < 1) return 'menos de 1 mês'
  const v = n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  return `${v} ${n < 2 ? 'mês' : 'meses'}`
}

/** Como a previsão foi feita, em linguagem simples. */
export function paybackMethodText(p: VehiclePayback): string {
  const pace = p.monthly_pace ? `${formatBRL(p.monthly_pace)} por mês` : ''
  const rental = p.active_rental ? ` da ${formatRentalNumber(p.active_rental)}` : ''
  switch (p.method) {
    case 'parcelas':
      return `As parcelas de aluguel já agendadas${rental} cobrem o que falta.`
    case 'parcelas_e_aluguel':
      return `Parcelas em aberto (${formatBRL(p.open_scheduled)}) e, depois delas, o aluguel atual${rental} (cerca de ${pace}).`
    case 'aluguel_atual':
      return `Ritmo do aluguel atual${rental}: cerca de ${pace}.`
    case 'media_recebimentos':
      return `Sem locação ativa: média recebida nos últimos 90 dias (${pace}).`
    case 'sem_previsao':
      return 'Sem locação ativa e sem recebimentos nos últimos 90 dias: não há como prever.'
    default:
      return ''
  }
}

/** Payback: aquisição − aluguel recebido, quanto falta e quando deve ser alcançado. */
export function VehiclePaybackCard({ payback: p, editHref }: { payback: VehiclePayback; editHref: string }) {
  if (p.status === 'sem_valor') {
    return (
      <Card>
        <CardHeader><CardTitle className="text-base font-semibold">Payback do veículo</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Informe o valor de aquisição no <Link href={editHref} className="text-signal hover:underline">cadastro do veículo</Link> para
          calcular quanto falta para o aluguel recebido pagar o investimento.
        </CardContent>
      </Card>
    )
  }
  const acq = p.acquisition_value ?? 0
  const pct = Math.max(0, Math.min(100, p.progress_pct ?? 0))
  const reached = p.status === 'alcancado'
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-semibold">Payback do veículo</CardTitle>
        <p className="text-xs text-muted-foreground">Valor de aquisição − parcelas de aluguel recebidas.</p>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
            <span>{formatBRL(p.received)} recebidos de {formatBRL(acq)}</span>
            <span className="font-mono tabular-nums">{(p.progress_pct ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>
          </div>
          <div role="progressbar" aria-label="Investimento recuperado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}
            className="h-2.5 overflow-hidden rounded-full bg-secondary">
            <div className={reached ? 'h-full rounded-full bg-positive' : 'h-full rounded-full bg-signal'} style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Valor de aquisição" value={formatBRL(acq)}
            detail={p.acquisition_date ? `Comprado em ${formatDate(p.acquisition_date)}` : 'Data de aquisição não informada'} />
          <StatCard label="Aluguel recebido" value={formatBRL(p.received)} tone="positive"
            detail={p.months_since_acquisition != null ? `Em ${months(p.months_since_acquisition)} desde a aquisição` : 'Juros e multa pagos inclusos'} />
          {reached ? (
            <>
              <StatCard label="Payback alcançado" value={p.reached_on ? formatDate(p.reached_on) : '—'} tone="positive"
                detail={p.months_to_reach != null ? `${months(p.months_to_reach)} após a aquisição` : 'Receitas já cobrem o investimento'} />
              <StatCard label="Recebido além da aquisição" value={formatBRL(p.received - acq)} tone="positive" detail="Antes de despesas e manutenção" />
            </>
          ) : (
            <>
              <StatCard label="Falta para o payback" value={formatBRL(p.remaining)} tone="signal"
                detail={`${(100 - (p.progress_pct ?? 0)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do valor de aquisição`} />
              <StatCard label="Previsão do payback" value={p.forecast_date ? formatDate(p.forecast_date) : 'Sem previsão'}
                tone={p.forecast_date ? 'default' : 'negative'}
                detail={p.forecast_date ? `Em cerca de ${months(p.months_to_forecast)}` : 'Sem receita prevista'} />
            </>
          )}
        </div>
        {!reached && (
          <div className="grid gap-1 text-xs text-muted-foreground" data-testid="payback-method">
            <p>{paybackMethodText(p)}</p>
            {p.overdue > 0 && p.method !== 'sem_previsao' && (
              <p>Considera {formatBRL(p.overdue)} em parcelas atrasadas como recebidos hoje.</p>
            )}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Cálculo bruto, feito no banco: caução e quilometragem excedente ficam fora, e despesas e manutenção não são descontadas.
        </p>
      </CardContent>
    </Card>
  )
}
