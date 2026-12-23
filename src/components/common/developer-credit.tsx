import { BRAND } from '@/lib/brand'
import { cn } from '@/lib/utils'

/** Aviso de autoria e direitos autorais do sistema (menu lateral, menu "Mais" e telas de acesso). */
export function DeveloperCredit({ className }: { className?: string }) {
  const { name, cnpj } = BRAND.developer
  return (
    <p className={cn('text-[0.68rem] leading-snug text-muted-foreground', className)}>
      <span className="font-semibold text-foreground/80">{BRAND.name}</span> é um sistema desenvolvido pela {name} (CNPJ {cnpj}),
      {' '}que detém todos os direitos autorais. © {BRAND.copyrightYear}
    </p>
  )
}
