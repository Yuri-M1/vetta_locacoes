import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function Pagination({ page, pageSize, total, basePath, params }: {
  page: number
  pageSize: number
  total: number
  basePath: string
  params: Record<string, string | undefined>
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  const href = (p: number) => {
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v)
    if (p > 1) sp.set('pagina', String(p))
    return `${basePath}${sp.size ? `?${sp}` : ''}`
  }
  return (
    <nav aria-label="Paginação" className="mt-4 flex items-center justify-between gap-2">
      {page > 1 ? (
        <Button asChild variant="outline"><Link href={href(page - 1)}><ChevronLeft /> Anterior</Link></Button>
      ) : <span />}
      <span className="text-sm text-muted-foreground">Página {page} de {pages}</span>
      {page < pages ? (
        <Button asChild variant="outline"><Link href={href(page + 1)}>Próxima <ChevronRight /></Link></Button>
      ) : <span />}
    </nav>
  )
}

export function parsePage(value: string | string[] | undefined): number {
  const n = Number(Array.isArray(value) ? value[0] : value)
  return Number.isInteger(n) && n > 0 ? n : 1
}
