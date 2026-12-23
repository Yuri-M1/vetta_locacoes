import { Logo } from '@/components/common/logo'
import { DeveloperCredit } from '@/components/common/developer-credit'
import { BRAND } from '@/lib/brand'

export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <main className="brand-angle relative flex min-h-dvh flex-col items-center justify-center px-5 py-10 pt-safe">
      <div className="w-full max-w-sm">
        <div className="mb-10 flex flex-col items-center gap-3">
          <Logo priority className="h-14" />
          <p className="text-center text-sm font-semibold text-signal">{BRAND.slogan}</p>
          <p className="font-mono text-[0.65rem] tracking-[0.25em] text-muted-foreground uppercase">Carros · Motos · Utilitários</p>
        </div>
        {children}
      </div>
      <DeveloperCredit className="mt-10 max-w-sm text-center" />
    </main>
  )
}
