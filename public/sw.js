/*
 * Service worker do Rodatrampo.
 *
 * Regras (ver docs/arquitetura.md):
 * - Só guarda arquivos públicos e imutáveis: /_next/static (nomes com hash), ícones, logos
 *   e a página /offline.
 * - Nunca guarda telas autenticadas, respostas de API, Server Actions, Supabase, PDFs,
 *   documentos ou fotos (dados pessoais e financeiros sempre vêm da rede).
 * - Sem rede, uma navegação mostra /offline. Nenhuma ação é enfileirada para depois:
 *   reenviar pagamentos ou baixas automaticamente poderia duplicar lançamentos.
 */
const VERSION = 'rodatrampo-v1'
const STATIC_CACHE = `${VERSION}-static`
const OFFLINE_URL = '/offline'
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png', '/icons/icon-512.png', '/brand/rodatrampo-logo-escuro.svg', '/brand/rodatrampo-simbolo.svg']

function isImmutableAsset(url) {
  return url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/brand/')
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE)
    await cache.addAll(PRECACHE)
    // Também guarda o CSS/JS que a página offline usa, para ela abrir sem rede.
    const response = await cache.match(OFFLINE_URL)
    if (response) {
      const html = await response.text()
      const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)]+/g) ?? [])]
      await Promise.all(assets.map((a) => cache.add(a).catch(() => undefined)))
    }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (isImmutableAsset(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE)
      const cached = await cache.match(request)
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok && response.type === 'basic') cache.put(request, response.clone())
      return response
    })())
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(request)
      } catch {
        const cache = await caches.open(STATIC_CACHE)
        return (await cache.match(OFFLINE_URL)) ?? new Response('Sem conexão.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
      }
    })())
  }
  // Demais requisições (dados, RSC, APIs, PDFs, Storage): rede direta, sem cache.
})
