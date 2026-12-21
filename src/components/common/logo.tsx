import Image from 'next/image'
import { cn } from '@/lib/utils'

type LogoProps = {
  variant?: 'horizontal' | 'symbol'
  /** Fundo onde o logo será aplicado. */
  tone?: 'dark' | 'light'
  className?: string
  priority?: boolean
}

/** Logotipo Vetta. Os arquivos ficam em public/brand (ver docs/marca/README.md). */
export function Logo({ variant = 'horizontal', tone = 'dark', className, priority }: LogoProps) {
  if (variant === 'symbol') {
    return (
      <Image src="/brand/vetta-simbolo.svg" alt="Vetta" width={190} height={195} priority={priority} className={cn('h-8 w-auto', className)} />
    )
  }
  return (
    <Image
      src={tone === 'dark' ? '/brand/vetta-logo-escuro.svg' : '/brand/vetta-logo-claro.svg'}
      alt="Vetta Global"
      width={590}
      height={178}
      priority={priority}
      className={cn('h-10 w-auto', className)}
    />
  )
}
