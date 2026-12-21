import type { Metadata } from 'next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { RecoveryForm } from './recovery-form'

export const metadata: Metadata = { title: 'Recuperar senha' }

export default async function RecoverPage({ searchParams }: PageProps<'/recuperar-senha'>) {
  const { erro } = await searchParams
  return (
    <section className="rounded-2xl bg-card p-6 shadow-card ring-1 ring-foreground/10">
      <h1 className="text-xl">Recuperar senha</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">Enviaremos um link para você definir uma nova senha.</p>
      {erro === 'link-invalido' && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>O link é inválido ou expirou. Solicite um novo abaixo.</AlertDescription>
        </Alert>
      )}
      <RecoveryForm />
    </section>
  )
}
