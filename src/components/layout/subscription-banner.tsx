import Link from 'next/link'
import { Clock, TriangleAlert } from 'lucide-react'
import type { Subscription } from '@/lib/auth/session'
import { subscriptionNotice } from '@/modules/tenants/subscription'
import { cn } from '@/lib/utils'

/** Faixa do teste gratuito / mensalidade em atraso, com link para a assinatura. */
export function SubscriptionBanner({ subscription }: { subscription: Subscription }) {
  const notice = subscriptionNotice(subscription)
  if (!notice) return null
  const Icon = notice.tone === 'warning' ? TriangleAlert : Clock
  return (
    <div role="status" data-testid="subscription-banner"
      className={cn('border-b px-4 py-2 text-sm lg:px-8 print:hidden',
        notice.tone === 'warning' ? 'border-warning/40 bg-warning/10 text-foreground' : 'border-signal/30 bg-signal/10 text-foreground')}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1">
        <Icon className={cn('size-4 shrink-0', notice.tone === 'warning' ? 'text-warning' : 'text-signal')} aria-hidden />
        <span>{notice.text}</span>
        <Link href="/assinatura" className="font-medium text-signal hover:underline">
          {subscription.is_admin ? 'Ver assinatura' : 'Saiba mais'}
        </Link>
      </div>
    </div>
  )
}
