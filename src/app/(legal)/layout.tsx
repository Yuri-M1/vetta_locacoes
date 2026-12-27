import Link from 'next/link'
import { Logo } from '@/components/common/logo'
import { DeveloperCredit } from '@/components/common/developer-credit'

export default function LegalLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-border pt-safe">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
          <Link href="/" aria-label="Rodatrampo — início"><Logo className="h-8" /></Link>
          <Link href="/cadastro" className="text-sm text-signal hover:underline">Teste grátis</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-10">
        <article className="legal-text grid gap-4 text-sm leading-relaxed text-foreground/90 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:text-muted-foreground [&_li]:text-muted-foreground">
          {children}
        </article>
      </main>
      <footer className="border-t border-border">
        <DeveloperCredit className="mx-auto max-w-3xl px-5 py-8" />
      </footer>
    </div>
  )
}
