import type { Metadata } from 'next'
import Link from 'next/link'
import { CircleCheck, Clock, Lock, Mail, MessageCircle, TriangleAlert } from 'lucide-react'
import { requireTenantMember, type SubscriptionState } from '@/lib/auth/session'
import { Button } from '@/components/ui/button'
import { AutoBilling } from '@/components/billing/auto-billing'
import { addDaysISO } from '@/lib/br/cnh'
import { formatDate, formatDateTime, todayISO } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { formatPhone } from '@/lib/br/phone'
import { createAdminClient } from '@/lib/supabase/admin'
import { billingStatus } from '@/modules/billing/config'
import { daysUntil, SUBSCRIPTION_STATE_LABELS } from '@/modules/tenants/subscription'

export const metadata: Metadata = { title: 'Assinatura' }

const HEADLINES: Record<SubscriptionState, string> = {
  teste: 'Você está no teste gratuito',
  teste_expirado: 'Seu período de teste terminou',
  em_dia: 'Assinatura em dia',
  atrasada: 'Mensalidade em atraso',
  bloqueada: 'Acesso bloqueado por falta de pagamento',
  suspensa: 'Conta suspensa',
  isenta: 'Conta isenta de mensalidade',
}

/** Ficha da empresa para pré-preencher a cobrança (sem assinatura, a RLS não deixa o usuário lê-la). */
async function billingPrefill(tenantId: string, fallbackEmail: string) {
  const { data: c } = await createAdminClient().from('company_settings')
    .select('person_type, legal_name, trade_name, cnpj, cpf, email, whatsapp, phone').eq('tenant_id', tenantId).maybeSingle()
  return {
    name: c?.legal_name || c?.trade_name || '',
    document: (c?.person_type === 'pf' ? c?.cpf : c?.cnpj) || c?.cnpj || c?.cpf || '',
    email: c?.email || fallbackEmail,
    mobile: c?.whatsapp || c?.phone || '',
  }
}

export default async function SubscriptionPage() {
  const { profile, subscription: s } = await requireTenantMember()
  // Pagamento online (Asaas) para o administrador da locadora; sem configuração, ficam as instruções manuais.
  const online = billingStatus().configured && s.is_admin && !s.billing_exempt && s.state !== 'suspensa'
  const prefill = online && !s.open_charge ? await billingPrefill(s.tenant_id, profile.email) : null
  const today = todayISO()
  const nextChargeOn = addDaysISO(s.next_due_on, -s.charge_days_before)
  const blocked = !s.has_access
  const Icon = blocked ? Lock : s.state === 'atrasada' ? TriangleAlert : s.state === 'teste' ? Clock : CircleCheck
  const whatsapp = s.contact_whatsapp?.replace(/\D/g, '')
  const trialDays = daysUntil(s.trial_ends_at)

  return (
    <section className="grid gap-5 rounded-2xl bg-card p-6 shadow-card ring-1 ring-foreground/10">
      <div className="flex items-start gap-3">
        <Icon className={blocked || s.state === 'atrasada' ? 'mt-0.5 size-6 shrink-0 text-warning' : 'mt-0.5 size-6 shrink-0 text-signal'} aria-hidden />
        <div>
          <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">{s.tenant_name}</p>
          <h1 className="mt-1 text-xl">{HEADLINES[s.state]}</h1>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-secondary/60 p-3">
          <dt className="text-xs text-muted-foreground">Situação</dt>
          <dd className="mt-1 font-medium" data-testid="subscription-state">{SUBSCRIPTION_STATE_LABELS[s.state]}</dd>
        </div>
        {!s.billing_exempt && (
          <div className="rounded-xl bg-secondary/60 p-3">
            <dt className="text-xs text-muted-foreground">Mensalidade</dt>
            <dd className="mt-1 font-mono font-medium tabular-nums">{formatBRL(s.monthly_price)}</dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">
              {Math.max(s.billable_vehicles, 1)} veículo(s) × {formatBRL(s.price_per_vehicle)}
            </dd>
          </div>
        )}
        {s.paid_until === null && !s.billing_exempt && (
          <div className="col-span-2 rounded-xl bg-secondary/60 p-3">
            <dt className="text-xs text-muted-foreground">{s.state === 'teste' ? 'Teste gratuito até' : 'Teste gratuito terminou em'}</dt>
            <dd className="mt-1 font-medium">
              {formatDateTime(s.trial_ends_at)}
              {s.state === 'teste' && <span className="text-muted-foreground"> · {trialDays <= 1 ? 'último dia' : `faltam ${trialDays} dias`}</span>}
            </dd>
          </div>
        )}
        {s.paid_until && (
          <div className="rounded-xl bg-secondary/60 p-3">
            <dt className="text-xs text-muted-foreground">Pago até</dt>
            <dd className="mt-1 font-medium">{formatDate(s.paid_until)}</dd>
          </div>
        )}
        {s.state === 'atrasada' && s.blocks_on && (
          <div className="rounded-xl bg-warning/10 p-3">
            <dt className="text-xs text-muted-foreground">Bloqueio em</dt>
            <dd className="mt-1 font-medium">{formatDate(s.blocks_on)}</dd>
          </div>
        )}
      </dl>

      {s.state === 'suspensa' && s.suspended_reason && (
        <p className="rounded-xl bg-warning/10 p-3 text-sm">Motivo: {s.suspended_reason}</p>
      )}

      {online && (
        <AutoBilling autoBilling={s.auto_billing} openCharge={s.open_charge}
          mustPayNow={s.state === 'teste_expirado' || s.state === 'atrasada' || s.state === 'bloqueada'}
          nextChargeOn={nextChargeOn > today ? nextChargeOn : today} nextDueOn={s.next_due_on > today ? s.next_due_on : today}
          prefill={prefill ?? { name: '', document: '', email: profile.email, mobile: '' }} />
      )}

      {!online && !s.billing_exempt && s.state !== 'suspensa' && (
        s.is_admin ? (
          <div className="grid gap-3 text-sm">
            <h2 className="text-base font-semibold">Como pagar</h2>
            {s.payment_instructions ? (
              <p className="whitespace-pre-line text-muted-foreground" data-testid="payment-instructions">{s.payment_instructions}</p>
            ) : (
              <p className="text-muted-foreground">Fale com a equipe do Rodatrampo para receber os dados de pagamento.</p>
            )}
            <p className="text-muted-foreground">
              Depois do pagamento, o acesso é liberado assim que a equipe do Rodatrampo confirmar o recebimento.
              Seus dados ficam guardados enquanto isso.
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {blocked ? 'O acesso da sua locadora está bloqueado. ' : ''}Fale com o administrador da sua locadora sobre a assinatura.
          </p>
        )
      )}

      {(s.contact_email || whatsapp) && (
        <div className="flex flex-wrap gap-2">
          {whatsapp && (
            <Button asChild variant="outline">
              <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden /> WhatsApp {formatPhone(s.contact_whatsapp)}
              </a>
            </Button>
          )}
          {s.contact_email && (
            <Button asChild variant="outline">
              <a href={`mailto:${s.contact_email}?subject=${encodeURIComponent(`Assinatura Rodatrampo — ${s.tenant_name}`)}`}>
                <Mail aria-hidden /> {s.contact_email}
              </a>
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        {s.has_access ? (
          <Button asChild><Link href="/dashboard">Voltar ao sistema</Link></Button>
        ) : <span />}
        <form action="/auth/sair" method="post">
          <Button type="submit" variant="ghost">Sair</Button>
        </form>
      </div>
    </section>
  )
}
