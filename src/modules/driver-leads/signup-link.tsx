'use client'

import { useState } from 'react'
import { Check, Copy, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { driverSignupUrl } from './links'

/** Link do formulário "Cadastre-se" do anúncio (para o botão do anúncio pago no Instagram). */
export function SignupLink({ code, compact }: { code: string; compact?: boolean }) {
  const url = driverSignupUrl(code)
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 3000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="grid gap-2" data-testid="signup-link">
      {!compact && <p className="text-sm font-medium">Link de cadastro do motorista</p>}
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-secondary/60 px-3 py-2 font-mono text-xs select-all">{url}</code>
        <Button type="button" size="icon" variant="outline" onClick={copy} aria-label="Copiar link">
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
        <Button asChild size="icon" variant="outline">
          <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Abrir o formulário"><ExternalLink aria-hidden /></a>
        </Button>
      </div>
      {!compact && (
        <p className="text-xs text-muted-foreground">
          Use no botão “Cadastre-se” do anúncio pago. O motorista preenche os dados e documentos, e o cadastro chega em
          Motoristas › Interessados para o administrador aprovar.
        </p>
      )}
    </div>
  )
}
