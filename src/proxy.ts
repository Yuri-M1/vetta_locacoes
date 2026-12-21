import type { NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'

export async function proxy(request: NextRequest) {
  return updateSession(request)
}

export const config = {
  matcher: [
    // Ignora arquivos estáticos, imagens, ícones e o service worker.
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|brand/|icons/|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)',
  ],
}
