import Image from 'next/image'
import { cn } from '@/lib/utils'

type LogoProps = {
  variant?: 'horizontal' | 'symbol'
  /** Fundo onde o logo será aplicado. */
  tone?: 'dark' | 'light'
  className?: string
  priority?: boolean
}

/** Logotipo Rodatrampo. Os arquivos ficam em public/brand (gerados por scripts/gerar-marca.mjs; ver docs/marca/README.md). */
/** Largura do logotipo horizontal (viewBox 0 0 LOGO_WIDTH 100), conferida pelos testes unitários. */
export const LOGO_WIDTH = 622

export function Logo({ variant = 'horizontal', tone = 'dark', className, priority }: LogoProps) {
  if (variant === 'symbol') {
    return (
      <Image src="/brand/rodatrampo-simbolo.svg" alt="Rodatrampo" width={120} height={100} priority={priority} className={cn('h-8 w-auto', className)} />
    )
  }
  return (
    <Image
      src={tone === 'dark' ? '/brand/rodatrampo-logo-escuro.svg' : '/brand/rodatrampo-logo-claro.svg'}
      alt="Rodatrampo"
      width={LOGO_WIDTH}
      height={100}
      priority={priority}
      className={cn('h-10 w-auto', className)}
    />
  )
}
