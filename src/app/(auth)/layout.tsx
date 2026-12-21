import { Logo } from '@/components/common/logo'

export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <main className="vetta-angle relative flex min-h-dvh flex-col items-center justify-center px-5 py-10 pt-safe">
      <div className="w-full max-w-sm">
        <div className="mb-10 flex flex-col items-center gap-3">
          <Logo priority className="h-14" />
          <p className="font-mono text-[0.7rem] tracking-[0.3em] text-gold uppercase">Locações de veículos</p>
        </div>
        {children}
      </div>
      <p className="mt-10 text-center text-xs text-muted-foreground">© Vetta Global · Tecnologia · Soluções · Importações</p>
    </main>
  )
}
