import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { formatBRL } from '@/lib/br/money'
import { formatPlate } from '@/lib/br/vehicle'
import { cn } from '@/lib/utils'
import type { VehicleResult } from '@/modules/finance/queries'

const VISIBLE = 10

const pct = (v: number | null) => (v == null ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`)
const tone = (v: number) => (v < 0 ? 'text-negative' : v > 0 ? 'text-positive' : 'text-muted-foreground')

function Row({ v, href, rank }: { v: VehicleResult; href: string; rank: number }) {
  return (
    <li>
      <Link href={href} className="grid min-h-14 grid-cols-[1.75rem_1fr_auto] items-center gap-x-2 rounded-lg px-2 py-2 hover:bg-secondary md:grid-cols-[1.75rem_minmax(0,2fr)_repeat(5,minmax(0,1fr))_1rem] md:gap-x-3">
        <span className="font-mono text-xs text-muted-foreground tabular-nums">{rank}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{v.brand} {v.model}</span>
          <span className="block font-mono text-xs text-muted-foreground">{formatPlate(v.plate)}</span>
        </span>
        {/* Celular: resultado em destaque e demais valores em uma linha. */}
        <span className="text-right md:hidden">
          <span className={cn('block font-mono text-sm font-semibold tabular-nums', tone(v.result_competence))}>{formatBRL(v.result_competence)}</span>
          <span className="block text-xs text-muted-foreground">margem {pct(v.margin)}</span>
        </span>
        <span className="col-span-2 col-start-2 mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground md:hidden">
          <span>Receita {formatBRL(v.revenue)}</span>
          <span>Manutenção {formatBRL(v.maintenance)}</span>
          {v.expenses > 0 && <span>Despesas {formatBRL(v.expenses)}</span>}
        </span>
        <span className="hidden text-right font-mono text-sm tabular-nums md:block">{formatBRL(v.revenue)}</span>
        <span className="hidden text-right font-mono text-sm tabular-nums md:block">{formatBRL(v.maintenance)}</span>
        <span className="hidden text-right font-mono text-sm tabular-nums md:block">{formatBRL(v.expenses)}</span>
        <span className={cn('hidden text-right font-mono text-sm font-semibold tabular-nums md:block', tone(v.result_competence))}>{formatBRL(v.result_competence)}</span>
        <span className="hidden text-right font-mono text-sm tabular-nums md:block">{pct(v.margin)}</span>
        <ChevronRight className="hidden size-4 text-muted-foreground md:block" aria-hidden />
      </Link>
    </li>
  )
}

/** Ranking de resultado por veículo (competência); cada linha abre o demonstrativo do veículo. */
export function VehicleRanking({ vehicles, hrefFor }: { vehicles: VehicleResult[]; hrefFor: (id: string) => string }) {
  if (!vehicles.length) return <p className="py-6 text-center text-sm text-muted-foreground">Nenhum veículo com movimento no período.</p>
  const head = vehicles.slice(0, VISIBLE)
  const rest = vehicles.slice(VISIBLE)
  return (
    <div>
      <div className="hidden grid-cols-[1.75rem_minmax(0,2fr)_repeat(5,minmax(0,1fr))_1rem] gap-x-3 px-2 pb-2 text-xs text-muted-foreground md:grid">
        <span>#</span>
        <span>Veículo</span>
        <span className="text-right">Receita</span>
        <span className="text-right">Manutenção</span>
        <span className="text-right">Despesas op.</span>
        <span className="text-right">Resultado</span>
        <span className="text-right">Margem</span>
        <span />
      </div>
      <ol className="grid gap-0.5">
        {head.map((v, i) => <Row key={v.vehicle_id} v={v} href={hrefFor(v.vehicle_id)} rank={i + 1} />)}
      </ol>
      {rest.length > 0 && (
        <details className="mt-1">
          <summary className="flex min-h-11 cursor-pointer items-center px-2 text-sm text-signal hover:underline">Mostrar todos ({vehicles.length})</summary>
          <ol className="grid gap-0.5">
            {rest.map((v, i) => <Row key={v.vehicle_id} v={v} href={hrefFor(v.vehicle_id)} rank={VISIBLE + i + 1} />)}
          </ol>
        </details>
      )}
    </div>
  )
}
