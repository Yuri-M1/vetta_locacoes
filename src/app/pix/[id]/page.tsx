import type { Metadata } from 'next'
import { createClient } from '@supabase/supabase-js'
import { publicEnv } from '@/lib/env'
import { formatDate } from '@/lib/br/date'
import { formatBRL } from '@/lib/br/money'
import { Logo } from '@/components/common/logo'
import { CopyPixButton } from '@/modules/messages/copy-pix-button'
import type { Database } from '@/types/database'

// Página do botão "Copiar código Pix" das mensagens do WhatsApp. Pública e sem sessão:
// mostra só a locadora, a referência da parcela, o valor e o código (nenhum dado do motorista) e expira em 30 dias.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Pagamento via Pix', robots: { index: false, follow: false } }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function loadPix(id: string) {
  if (!UUID.test(id)) return null
  // Cliente anônimo (sem os cookies de quem abre): pix_link só devolve códigos dentro da validade.
  const supabase = createClient<Database>(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await supabase.rpc('pix_link', { p_id: id })
  if (error) return null
  return data?.[0] ?? null
}

export default async function PixPage({ params }: PageProps<'/pix/[id]'>) {
  const { id } = await params
  const pix = await loadPix(id)

  return (
    <div className="flex min-h-dvh flex-col items-center bg-background px-5 pt-safe pb-10">
      <main className="mt-10 w-full max-w-md">
        {!pix ? (
          <section className="rounded-2xl bg-card p-6 text-center shadow-card ring-1 ring-foreground/10">
            <h1 className="text-lg font-semibold">Código Pix indisponível</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Este link expirou ou não existe. Fale com a locadora para receber os dados de pagamento atualizados.
            </p>
          </section>
        ) : (
          <section className="grid gap-4 rounded-2xl bg-card p-6 shadow-card ring-1 ring-foreground/10" data-testid="pix-page">
            <div>
              <p className="text-sm text-muted-foreground">Pagamento para</p>
              <h1 className="text-lg font-semibold">{pix.company}</h1>
              {pix.label && <p className="text-sm text-muted-foreground">{pix.label}</p>}
            </div>
            {Number(pix.amount) > 0 && (
              <div>
                <p className="text-sm text-muted-foreground">Valor</p>
                <p className="text-2xl font-bold tabular-nums">{formatBRL(pix.amount)}</p>
                {pix.due_date && <p className="text-xs text-muted-foreground">Vencimento: {formatDate(pix.due_date)}</p>}
              </div>
            )}
            <div>
              <p className="mb-1 text-sm text-muted-foreground">Pix copia e cola</p>
              <p className="rounded-lg bg-secondary/60 p-3 font-mono text-xs break-all select-all" data-testid="pix-code">{pix.code}</p>
            </div>
            <CopyPixButton code={pix.code} />
            {pix.invoice_url && /^https:\/\/([a-z0-9-]+\.)*asaas\.com\//.test(pix.invoice_url) && (
              <a href={pix.invoice_url} target="_blank" rel="noopener noreferrer" className="text-center text-sm text-signal underline">
                Ver a cobrança no Asaas (QR Code)
              </a>
            )}
            <ol className="ml-5 list-decimal text-sm text-muted-foreground">
              <li>Toque em “Copiar código Pix”.</li>
              <li>Abra o app do seu banco e escolha Pix &gt; Pix Copia e Cola.</li>
              <li>Cole o código, confira o valor e o recebedor, e confirme.</li>
            </ol>
          </section>
        )}
      </main>
      <footer className="mt-auto pt-10">
        <Logo className="h-6 opacity-70" />
      </footer>
    </div>
  )
}
