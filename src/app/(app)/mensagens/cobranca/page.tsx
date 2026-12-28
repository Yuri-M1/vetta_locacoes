import type { Metadata } from 'next'
import Link from 'next/link'
import { requirePermission } from '@/lib/auth/session'
import { formatDate, formatDateTime } from '@/lib/br/date'
import { MESSAGE_STATUS } from '@/lib/labels'
import { PageHeader } from '@/components/layout/page-header'
import { StatusBadge } from '@/components/common/status-badge'
import { AutomationForm } from '@/modules/messages/automation-form'
import {
  getCollectionSettings, getMetaTemplateStates, getOverdueAutomation, listAutomationMessages, listMessageTemplates,
} from '@/modules/messages/queries'

export const metadata: Metadata = { title: 'Cobrança automática' }

function percent(value: number | null): string {
  return value === null ? '—' : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
}

export default async function OverdueAutomationPage() {
  await requirePermission('messages.broadcast')
  const [all, automation, settings, recent] = await Promise.all([
    listMessageTemplates({ activeOnly: true }),
    getOverdueAutomation(),
    getCollectionSettings(),
    listAutomationMessages(),
  ])
  // Sem texto livre: a mensagem sai sozinha, sem ninguém para preencher.
  const eligible = all.filter((t) => !t.variables.includes('livre'))
  const states = await getMetaTemplateStates(eligible)
  const templates = eligible.map((t) => {
    const st = states?.get(t.id)
    return st && !st.usable ? { ...t, notice: st.label.toLowerCase() } : t
  })

  return (
    <>
      <PageHeader eyebrow="Mensagens" title="Cobrança automática"
        description="Lembrete pelo WhatsApp para o motorista com parcela vencida e não paga, com o valor atualizado e o Pix copia e cola da locadora." />

      <section className="mb-4 max-w-2xl rounded-xl bg-card p-4 text-sm shadow-card ring-1 ring-foreground/10">
        <p className="font-medium">Regras de atraso usadas no valor atualizado</p>
        <p className="mt-1 text-muted-foreground">
          Multa de {percent(settings.lateFee)} e juros de {percent(settings.interest)} ao mês (pro rata por dia), com{' '}
          {settings.graceDays === 1 ? '1 dia' : `${settings.graceDays} dias`} de carência. Cada locação usa os percentuais
          gravados no seu contrato; os padrões ficam em <Link href="/configuracoes" className="underline">Configurações &gt; Empresa</Link>.
          {settings.graceDays > 0 && ' Dentro da carência, o valor atualizado é igual ao valor em aberto.'}
        </p>
        <p className="mt-2 text-muted-foreground">
          {settings.asaasConnected
            ? 'Asaas conectado: o Pix de cada cobrança é gerado no Asaas com o valor atualizado, e o pagamento dá baixa automática na parcela.'
            : <>Pix da chave cadastrada (baixa manual). Para Pix por parcela com baixa automática, conecte o <Link href="/configuracoes/asaas" className="underline">Asaas</Link>.</>}
        </p>
      </section>

      <AutomationForm templates={templates} automation={automation} hasPix={settings.hasPix} />

      <section className="mt-8 max-w-2xl">
        <h2 className="mb-2 text-base font-semibold">Últimas cobranças</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma cobrança automática enviada ainda.</p>
        ) : (
          <ul className="grid gap-2" data-testid="automation-messages">
            {recent.map((m) => {
              const s = MESSAGE_STATUS[m.status]
              return (
                <li key={m.id} className="rounded-xl bg-card p-3 text-sm shadow-card ring-1 ring-foreground/10">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{m.driver ?? 'Motorista'}</p>
                      <p className="text-xs text-muted-foreground">
                        {m.installment ? `Parcela nº ${m.installment}` : 'Parcela'}{m.due_date ? ` · venceu em ${formatDate(m.due_date)}` : ''}
                        {' · '}{formatDateTime(m.created_at)}
                      </p>
                    </div>
                    <StatusBadge label={s.label} tone={s.tone} />
                  </div>
                  {m.status === 'falhou' && m.error && <p className="mt-1 text-xs text-negative">{m.error}</p>}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}
