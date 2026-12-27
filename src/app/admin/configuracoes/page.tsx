import type { Metadata } from 'next'
import { CircleCheck, CircleDashed } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { PlatformSettingsForm } from '@/components/platform/platform-settings-form'
import { billingStatus } from '@/modules/billing/config'
import { emailStatus } from '@/modules/emails/config'
import { getPlatformSettings } from '@/modules/platform/queries'

export const metadata: Metadata = { title: 'Configurações' }

function Item({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  const Icon = ok ? CircleCheck : CircleDashed
  return (
    <li className="flex items-start gap-2">
      <Icon className={`mt-0.5 size-4 shrink-0 ${ok ? 'text-positive' : 'text-muted-foreground'}`} aria-hidden />
      <span><span className="font-medium">{label}</span> <span className="text-muted-foreground">— {hint}</span></span>
    </li>
  )
}

export default async function PlatformSettingsPage() {
  const settings = await getPlatformSettings()
  const billing = billingStatus()
  const email = emailStatus()
  return (
    <>
      <PageHeader eyebrow="Plataforma" title="Configurações comerciais"
        description="Preço, teste gratuito, tolerância de atraso e como as locadoras pagam a mensalidade." />
      <section aria-labelledby="asaas" className="mb-4 grid max-w-2xl gap-2 rounded-xl bg-card p-5 text-sm shadow-card ring-1 ring-foreground/10">
        <h2 id="asaas" className="font-semibold">
          Cobrança automática (Asaas){billing.environment && <span className="ml-2 font-mono text-xs tracking-widest text-signal uppercase">{billing.environment}</span>}
        </h2>
        <ul className="grid gap-1.5">
          <Item ok={billing.configured} label="Chave da API" hint={billing.configured ? 'configurada' : 'defina ASAAS_API_KEY no servidor'} />
          <Item ok={billing.webhook} label="Webhook" hint={billing.webhook ? 'token configurado (confirma pagamentos e libera o acesso)' : 'defina ASAAS_WEBHOOK_TOKEN e cadastre o webhook no Asaas'} />
          <Item ok={billing.scheduler} label="Agendador" hint={billing.scheduler ? 'gera as faturas antes do vencimento' : 'defina BILLING_CRON_SECRET e registre o gerador no banco'} />
        </ul>
        <p className="text-xs text-muted-foreground">Passo a passo em docs/implantacao.md (seção “Cobrança automática pelo Asaas”).</p>
      </section>
      <section aria-labelledby="emails" className="mb-4 grid max-w-2xl gap-2 rounded-xl bg-card p-5 text-sm shadow-card ring-1 ring-foreground/10">
        <h2 id="emails" className="font-semibold">E-mails automáticos (Resend)</h2>
        <ul className="grid gap-1.5">
          <Item ok={email.configured} label="Chave da API" hint={email.configured ? 'configurada (boas-vindas, fim do teste, pagamento recebido e bloqueio)' : 'defina RESEND_API_KEY no servidor'} />
          <Item ok={email.scheduler} label="Agendador" hint={email.scheduler ? 'envia os lembretes de hora em hora' : 'defina EMAIL_CRON_SECRET e registre o processador no banco'} />
        </ul>
        <p className="text-xs text-muted-foreground">Passo a passo em docs/implantacao.md (seção “E-mails pelo Resend”).</p>
      </section>
      <PlatformSettingsForm settings={settings} />
    </>
  )
}
