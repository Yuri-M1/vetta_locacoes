import { defineCloudflareConfig } from '@opennextjs/cloudflare'
import staticAssetsIncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache'

// As telas são dinâmicas (sessão por usuário, cacheComponents desligado): o cache incremental só
// precisa servir as poucas páginas pré-renderizadas no build (/login, /offline...), direto dos
// arquivos estáticos. Dispensa R2/KV.
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
})
