import { Logo } from '@/components/common/logo'
import { DeveloperCredit } from '@/components/common/developer-credit'

/** Telas da conta da locadora que funcionam mesmo com o acesso bloqueado. */
export default function AccountLayout({ children }: LayoutProps<'/'>) {
  return (
    <main className="brand-angle relative flex min-h-dvh flex-col items-center px-5 py-10 pt-safe">
      <div className="w-full max-w-lg">
        <div className="mb-8 flex justify-center"><Logo priority className="h-12" /></div>
        {children}
      </div>
      <DeveloperCredit className="mt-10 max-w-sm text-center" />
    </main>
  )
}
