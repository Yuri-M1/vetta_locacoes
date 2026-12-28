import type { Metadata } from 'next'
import Link from 'next/link'
import { Landmark, PlugZap, Receipt } from 'lucide-react'
import { requirePermission } from '@/lib/auth/session'
import { formatDate, formatDateTime } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import type { Tone } from '@/lib/labels'
import { PageHeader } from '@/components/layout/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { DetailList } from '@/components/common/detail-list'
import { StatusBadge } from '@/components/common/status-badge'
import { AsaasConnectForm, AsaasDisconnectButton } from '@/modules/asaas/asaas-controls'
import { getAsaasStatus, getBankData, listRecentCharges, type ChargeStatus } from '@/modules/asaas/queries'

export const metadata: Metadata = { title: 'Recebimentos pelo Asaas' }

const CHARGE_STATUS: Record<ChargeStatus, { label: string; tone: Tone }> = {
  pendente: { label: 'Aguardando pagamento', tone: 'info' },
  paga: { label: 'Paga', tone: 'positive' },
  cancelada: { label: 'Cancelada', tone: 'neutral' },
  estornada: { label: 'Estornada', tone: 'negative' },
}

const ACCOUNT_TYPES: Record<string, string> = { corrente: 'Conta corrente', poupanca: 'Poupança', pagamento: 'Conta de pagamento' }

function documentText(doc: string | null): string | null {
  if (!doc) return null
  if (/^\d{11}$/.test(doc)) return doc.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
  if (/^[0-9A-Z]{12}\d{2}$/.test(doc)) return doc.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5')
  return doc
}

export default async function AsaasSettingsPage() {
  await requirePermission('settings.company')
  const [status, bank, charges] = await Promise.all([getAsaasStatus(), getBankData(), listRecentCharges()])

  return (
    <>
      <PageHeader eyebrow="Configurações" title="Recebimentos pelo Asaas"
        description="Conecte a conta do Asaas da locadora: cada lembrete leva um Pix só daquela parcela e o pagamento dá baixa sozinho no financeiro." />

      <div className="grid max-w-3xl gap-4">
        <Card><CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold"><PlugZap className="size-5 text-signal" /> Conta do Asaas</h2>
            {status.connected
              ? <StatusBadge label={status.environment === 'sandbox' ? 'Conectado (sandbox)' : 'Conectado'} tone={status.environment === 'sandbox' ? 'warning' : 'positive'} />
              : <StatusBadge label="Não conectado" tone="neutral" />}
          </div>

          {status.connected ? (
            <>
              <DetailList items={[
                { label: 'Conta', value: status.accountName },
                { label: 'CPF/CNPJ da conta', value: documentText(status.accountDocument) },
                { label: 'Ambiente', value: status.environment === 'sandbox' ? 'Sandbox (testes, sem dinheiro real)' : 'Produção' },
                { label: 'Chave da API', value: status.keyHint ? `•••• ${status.keyHint}` : null, mono: true },
                { label: 'Conectado em', value: status.connectedAt ? formatDateTime(status.connectedAt) : null },
                { label: 'Último aviso do Asaas', value: status.lastEventAt ? formatDateTime(status.lastEventAt) : 'Nenhum ainda' },
              ]} />
              {!status.pixKeyOk && (
                <p role="alert" className="rounded-lg bg-warning/10 p-3 text-sm text-warning ring-1 ring-warning/30">
                  Ao conectar, a conta não tinha chave Pix ativa no Asaas. Cadastre uma chave Pix no Asaas (Pix &gt; Minhas chaves) e
                  conecte de novo: sem ela o Asaas não gera o Pix das cobranças e as mensagens usam o Pix de Dados da empresa.
                </p>
              )}
              <div className="grid gap-3 border-t border-border pt-4">
                <AsaasConnectForm reconnect />
                <AsaasDisconnectButton />
              </div>
            </>
          ) : (
            <>
              <ul className="ml-5 list-disc text-sm text-muted-foreground">
                <li>Nos lembretes e cobranças com o campo Pix, o sistema cria no Asaas uma cobrança Pix daquela parcela, com o valor da mensagem.</li>
                <li>Quando o motorista paga, o Asaas avisa o sistema e o recebimento é lançado na parcela automaticamente (com multa e juros pela regra do contrato).</li>
                <li>Parcela recebida por outro meio tem a cobrança cancelada no Asaas.</li>
                <li>O dinheiro cai na conta do Asaas da locadora; o Rodatrampo não movimenta valores.</li>
              </ul>
              <AsaasConnectForm reconnect={false} />
              <p className="text-xs text-muted-foreground">
                A chave fica guardada criptografada e só o servidor a usa. Use uma chave de sandbox para testar antes.
              </p>
            </>
          )}
        </CardContent></Card>

        <Card><CardContent className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold"><Landmark className="size-5 text-signal" /> Dados bancários e Pix da locadora</h2>
            <Link href="/configuracoes/empresa" className="text-sm text-signal hover:underline">Editar em Dados da empresa</Link>
          </div>
          <DetailList items={[
            { label: 'Banco', value: bank?.bank_name ? `${bank.bank_code ? `${bank.bank_code} · ` : ''}${bank.bank_name}` : null },
            { label: 'Agência', value: bank?.bank_agency },
            { label: 'Conta', value: bank?.bank_account ? `${bank.bank_account}${bank.bank_account_type ? ` (${ACCOUNT_TYPES[bank.bank_account_type] ?? bank.bank_account_type})` : ''}` : null },
            { label: 'Titular', value: bank?.bank_holder_name },
            { label: 'CPF/CNPJ do titular', value: documentText(bank?.bank_holder_document ?? null) },
            { label: 'Chave Pix', value: bank?.pix_key ? `${bank.pix_key} (${bank.pix_key_type})` : null },
          ]} />
          <p className="text-xs text-muted-foreground">
            Usados em recibos e contratos. A chave Pix daqui vale para as mensagens quando o Asaas não está conectado (ou fica fora do ar).
          </p>
        </CardContent></Card>

        <Card><CardContent className="grid gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Receipt className="size-5 text-signal" /> Últimas cobranças no Asaas</h2>
          {charges.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma cobrança criada ainda. Elas aparecem quando um lembrete com Pix é enviado.</p>
          ) : (
            <ul className="grid gap-2" data-testid="asaas-charges">
              {charges.map((c) => {
                const s = CHARGE_STATUS[c.status]
                return (
                  <li key={c.id} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">{c.driver ?? 'Motorista'}{c.installment ? ` · parcela nº ${c.installment}` : ''}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatBRL(c.value)} · vence {formatDate(c.dueDate)}{c.paidAt ? ` · paga em ${formatDateTime(c.paidAt)}` : ''}
                        </p>
                      </div>
                      <StatusBadge label={s.label} tone={s.tone} />
                    </div>
                    {(c.note || c.cancelError) && <p className="mt-1 text-xs text-warning">{c.note ?? c.cancelError}</p>}
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent></Card>
      </div>
    </>
  )
}
