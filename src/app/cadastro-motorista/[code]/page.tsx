import type { Metadata } from 'next'
import { Logo } from '@/components/common/logo'
import { isPublicCode } from '@/modules/driver-leads/format'
import { getSignupInfo } from '@/modules/driver-leads/queries'
import { DriverLeadForm } from '@/modules/driver-leads/lead-form'
import { costLines, depositText, formatAdMoney, yearLabel } from '@/modules/listings/format'

// Formulário público do botão "Cadastre-se" do anúncio (cadastromotorista.rodatrampo.com/{código}).
// Sem sessão: os dados vão às Server Actions, que usam a service role depois de validar.
export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: PageProps<'/cadastro-motorista/[code]'>): Promise<Metadata> {
  const { code } = await params
  const info = isPublicCode(code) ? await getSignupInfo(code) : null
  return {
    title: info ? `Cadastro de motorista · ${info.company_name}` : 'Cadastro de motorista',
    robots: { index: false, follow: false },
  }
}

export default async function DriverSignupPage({ params, searchParams }: PageProps<'/cadastro-motorista/[code]'>) {
  const { code } = await params
  const sp = await searchParams
  const info = isPublicCode(code) ? await getSignupInfo(code) : null
  const utm = Object.fromEntries(Object.entries(sp).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])))

  if (!info || !info.accepting) {
    return (
      <Shell>
        <section className="rounded-2xl bg-card p-6 text-center shadow-card ring-1 ring-foreground/10" data-testid="lead-unavailable">
          <h1 className="text-lg font-semibold">{info ? 'Cadastro encerrado' : 'Link de cadastro inválido'}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {info
              ? `A ${info.company_name} não está mais recebendo cadastros para este veículo.`
              : 'Confira o link do anúncio ou fale com a locadora.'}
          </p>
        </section>
      </Shell>
    )
  }

  const vehicle = [info.brand, info.model, info.version].filter(Boolean).join(' ')
  const vehicleLabel = `${vehicle} ${yearLabel(info.manufacture_year, info.model_year)}`
  const deposit = depositText(info)

  return (
    <Shell>
      <header className="grid gap-4 rounded-2xl bg-card p-5 shadow-card ring-1 ring-foreground/10 sm:p-6">
        <div className="flex items-center gap-3">
          {info.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={info.logo_url} alt="" className="size-12 shrink-0 rounded-lg bg-white object-contain p-1" />
          )}
          <div className="min-w-0">
            <p className="font-mono text-[0.68rem] tracking-[0.2em] text-signal uppercase">Cadastro de motorista</p>
            <h1 className="text-xl leading-tight" data-testid="lead-company">{info.company_name}</h1>
          </div>
        </div>
        <div className="rounded-xl bg-secondary/60 p-4">
          <p className="text-lg font-semibold" data-testid="lead-vehicle">{vehicleLabel}</p>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Semana</dt>
            <dd className="text-right font-semibold tabular-nums">{formatAdMoney(info.weekly_price)}</dd>
            <dt className="text-muted-foreground">Caução</dt>
            <dd className="text-right font-semibold tabular-nums">{deposit.main}{deposit.sub && <span className="block text-xs font-normal text-muted-foreground">{deposit.sub}</span>}</dd>
          </dl>
          <ul className="mt-2 text-xs text-muted-foreground">
            {costLines(info.maintenance_by, info.insurance_by).map((l) => <li key={l}>{l}</li>)}
          </ul>
        </div>
        <p className="text-sm text-muted-foreground">
          Preencha o cadastro com seus dados e documentos. A {info.company_name} analisa e entra em contato por e-mail ou WhatsApp.
        </p>
      </header>

      <section className="mt-4 rounded-2xl bg-card p-5 shadow-card ring-1 ring-foreground/10 sm:p-6">
        <DriverLeadForm code={code.toLowerCase()} companyName={info.company_name} vehicleLabel={vehicleLabel} utm={utm} />
      </section>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center bg-background px-4 pt-safe pb-10">
      <main className="mt-6 w-full max-w-xl sm:mt-10">{children}</main>
      <footer className="mt-auto grid justify-items-center gap-2 pt-10 text-center text-xs text-muted-foreground">
        <Logo className="h-6 opacity-70" />
        <p>
          Seus dados são usados só para a análise do cadastro.{' '}
          <a href="https://rodatrampo.com/privacidade" target="_blank" rel="noopener noreferrer" className="underline">Política de privacidade</a>
        </p>
      </footer>
    </div>
  )
}
