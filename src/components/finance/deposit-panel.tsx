import { Card, CardContent } from '@/components/ui/card'
import { StatusBadge } from '@/components/common/status-badge'
import { AmountRow } from '@/components/finance/stat-card'
import { formatDate, formatDateTime } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { DEPOSIT_MOVEMENT_KINDS, PAYMENT_METHODS } from '@/lib/labels'
import { DepositActions, ReverseDepositButton } from '@/modules/finance/deposit-actions'
import type { getRentalDeposit } from '@/modules/finance/queries'

type Data = Awaited<ReturnType<typeof getRentalDeposit>>

/** Aba "Caução" da locação: saldo, movimentos e ações (só administração/gerência). */
export function DepositPanel({ rental, data, canManage, today }: {
  rental: { id: string; status: string; deposit_amount: number; payment_method: string | null }
  data: Data
  canManage: boolean
  today: string
}) {
  const s = data.summary
  const n = (v: number | null | undefined) => Number(v ?? 0)
  if (!n(rental.deposit_amount) && data.movements.length === 0) {
    return <p className="text-sm text-muted-foreground">Esta locação não tem caução contratada.</p>
  }
  return (
    <div className="grid gap-4">
      <Card><CardContent>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-signal">Caução</h3>
          {canManage && (
            <DepositActions rentalId={rental.id} toReceive={n(s?.to_receive)} balance={n(s?.balance)} today={today}
              canReceive={rental.status !== 'cancelada'} defaultMethod={rental.payment_method} />
          )}
        </div>
        <AmountRow label="Contratada" value={formatBRL(rental.deposit_amount)} />
        <AmountRow label="Recebida" value={formatBRL(n(s?.received))} />
        {n(s?.discounted) > 0 && <AmountRow label="Descontada (retida)" value={formatBRL(-n(s?.discounted))} />}
        {n(s?.refunded) > 0 && <AmountRow label="Devolvida" value={formatBRL(-n(s?.refunded))} />}
        <AmountRow label="Saldo em poder da empresa" value={formatBRL(n(s?.balance))} strong />
        {n(s?.to_receive) > 0 && rental.status !== 'cancelada' && <AmountRow label="Falta receber" value={formatBRL(n(s?.to_receive))} muted />}
        <p className="mt-3 text-xs text-muted-foreground">A caução é garantia e não entra como receita da locação. Descontos retidos aparecem separados nos relatórios.</p>
      </CardContent></Card>
      {data.movements.length > 0 && (
        <ul className="grid gap-2">
          {data.movements.map((m) => (
            <li key={m.id} className={`flex flex-wrap items-start justify-between gap-2 rounded-xl bg-card p-4 shadow-card ring-1 ring-foreground/10 ${m.reversed_at ? 'opacity-70' : ''}`}>
              <div>
                <p className="font-semibold">
                  {DEPOSIT_MOVEMENT_KINDS[m.kind]} · <span className="font-mono">{formatBRL(m.amount)}</span>
                  {m.reversed_at && <span className="ml-2"><StatusBadge label="Estornado" tone="negative" /></span>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(m.moved_on)}{m.method ? ` · ${PAYMENT_METHODS[m.method]}` : ''}{m.reason ? ` · ${m.reason}` : ''}
                  {m.author?.full_name ? ` · ${m.author.full_name}` : ''}
                </p>
                {m.reversed_at && <p className="mt-1 text-xs text-negative">Estornado em {formatDateTime(m.reversed_at)}: {m.reversal_reason}</p>}
              </div>
              {canManage && !m.reversed_at && <ReverseDepositButton id={m.id} label={DEPOSIT_MOVEMENT_KINDS[m.kind].toLowerCase()} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
