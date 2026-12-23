import { Construction } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'

type ModulePendingProps = {
  title: string
  description: string
  phase: number
  scope: string[]
}

/**
 * Indica, de forma explícita, um módulo ainda não entregue no plano de fases.
 * Não simula dados nem oferece ações: lista apenas o que será implementado.
 */
export function ModulePending({ title, description, phase, scope }: ModulePendingProps) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <section className="rounded-xl border border-dashed border-border bg-card/40 p-6">
        <div className="flex items-start gap-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-secondary">
            <Construction className="size-5 text-signal" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[0.68rem] tracking-[0.25em] text-signal uppercase">Fase {phase}</p>
            <h2 className="mt-1 text-base">Módulo em implementação</h2>
            <p className="mt-1 text-sm text-muted-foreground">Este módulo será entregue na Fase {phase} e incluirá:</p>
            <ul className="mt-3 grid gap-1.5 text-sm text-foreground/85">
              {scope.map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="mt-2 size-1 shrink-0 rounded-full bg-signal" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </>
  )
}
