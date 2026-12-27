import { getSubscription, requireProfile } from '@/lib/auth/session'
import { ROLE_LABELS } from '@/lib/auth/permissions'
import { AppHeader } from '@/components/layout/app-header'
import { BottomNav } from '@/components/layout/bottom-nav'
import { Sidebar } from '@/components/layout/sidebar'
import { navItemsFor } from '@/components/layout/nav-items'
import { SubscriptionBanner } from '@/components/layout/subscription-banner'

export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const profile = await requireProfile()
  const items = navItemsFor(profile.role)
  const subscription = await getSubscription()

  return (
    <div className="min-h-dvh">
      {/* Navegação fica fora da impressão (recibos e relatórios impressos pelo navegador). */}
      <div className="print:hidden"><Sidebar items={items} /></div>
      <div className="lg:pl-64 print:pl-0">
        <AppHeader name={profile.full_name} email={profile.email} roleLabel={ROLE_LABELS[profile.role]} />
        {subscription && <SubscriptionBanner subscription={subscription} />}
        <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+1.5rem)] lg:px-8 lg:pt-8 lg:pb-12 print:max-w-none print:p-0">
          {children}
        </main>
      </div>
      <div className="print:hidden"><BottomNav items={items} /></div>
    </div>
  )
}
