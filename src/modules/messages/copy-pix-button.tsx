'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Copia o Pix copia e cola; sem a API de área de transferência, cai no execCommand com uma caixa de texto temporária. */
export function CopyPixButton({ code, copiedHint = 'Agora cole no app do seu banco.' }: { code: string; copiedHint?: string }) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)

  async function copy() {
    let ok = false
    try {
      await navigator.clipboard.writeText(code)
      ok = true
    } catch {
      const area = document.createElement('textarea')
      area.value = code
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      try { ok = document.execCommand('copy') } catch { ok = false }
      area.remove()
    }
    setCopied(ok)
    setFailed(!ok)
    if (ok) setTimeout(() => setCopied(false), 4000)
  }

  return (
    <div className="grid gap-1">
      <Button type="button" size="lg" className="w-full" onClick={copy} data-testid="copy-pix">
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copied ? 'Código copiado' : 'Copiar código Pix'}
      </Button>
      <p role="status" aria-live="polite" className="text-center text-xs text-muted-foreground">
        {copied ? copiedHint : failed ? 'Não foi possível copiar: toque e segure o código acima para copiar.' : ''}
      </p>
    </div>
  )
}
