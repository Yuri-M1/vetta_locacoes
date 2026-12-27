/* eslint-disable @next/next/no-img-element -- logotipo do Storage, tamanho e domínio variáveis */
import { getSubscription } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w))
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? 'R').slice(0, 2)).toUpperCase()
}

/** Nome (e logomarca) da locadora em destaque no topo do painel. */
export async function TenantHeading() {
  const supabase = await createClient()
  const [{ data: company }, subscription] = await Promise.all([
    supabase.from('company_settings').select('trade_name, legal_name, logo_path').maybeSingle(),
    getSubscription(),
  ])
  const name = company?.trade_name?.trim() || company?.legal_name?.trim() || subscription?.tenant_name || ''
  if (!name) return null
  const logoUrl = company?.logo_path ? supabase.storage.from('branding').getPublicUrl(company.logo_path).data.publicUrl : null

  return (
    <section aria-label="Locadora" className="mb-5 flex items-center gap-4 rounded-2xl bg-card p-4 shadow-card ring-1 ring-foreground/10 md:p-5">
      {logoUrl ? (
        <img src={logoUrl} alt="" className="size-14 shrink-0 rounded-xl bg-white object-contain p-1.5 ring-1 ring-foreground/10 md:size-16" />
      ) : (
        <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-xl bg-signal font-mono text-lg font-semibold text-asphalt md:size-16 md:text-xl">
          {initials(name)}
        </span>
      )}
      <div className="min-w-0">
        <p className="font-mono text-[0.68rem] tracking-[0.25em] text-muted-foreground uppercase">Locadora</p>
        <p className="line-clamp-2 text-xl leading-tight font-semibold break-words sm:text-2xl md:text-3xl" data-testid="tenant-name">{name}</p>
      </div>
    </section>
  )
}
