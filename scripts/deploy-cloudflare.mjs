// Publica a aplicação no Cloudflare Workers (adaptador OpenNext): `pnpm deploy:cloudflare`.
//
// Requisitos: Docker em execução e `npx wrangler login` feito uma vez nesta máquina.
//
// Como funciona:
// 1. Cópia limpa: só os arquivos versionados (git ls-files), sem nenhum .env. O adaptador embute no
//    Worker, como valores padrão, tudo o que estiver em .env / .env.local; na pasta do projeto isso
//    levaria as chaves do Supabase LOCAL para a nuvem.
// 2. Build e publicação dentro de um contêiner Linux (node:24): o OpenNext não é compatível com
//    Windows (cria links simbólicos, que o Windows só permite no Modo de Desenvolvedor).
// 3. Variáveis públicas (NEXT_PUBLIC_*) vêm de .env.nuvem e entram no build; a chave de serviço do
//    Supabase (e as do WhatsApp, se houver) vai como segredo do Worker (--secrets-file), em arquivo
//    temporário apagado ao final. Nada disso vai para o navegador nem para o repositório.
import { execFileSync, execSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const WORK = path.join(os.tmpdir(), 'vetta-cloudflare-deploy')
const ENV_FILE = path.join(ROOT, '.env.nuvem')
const IMAGE = 'node:24-bookworm' // imagem completa: traz os certificados de CA que o wrangler exige
const PUBLIC_KEYS = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SITE_URL']
const SECRET_KEYS = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'WHATSAPP_PROVIDER',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_BUSINESS_ACCOUNT_ID',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
  'MESSAGING_CRON_SECRET',
  'WHATSAPP_CONTRACT_TEMPLATE',
  'WHATSAPP_TEMPLATE_LANGUAGE',
  'WHATSAPP_API_VERSION',
  'FIPE_API_TOKEN',
  'RESEND_API_KEY',
  'TRIAL_MANUAL_FROM',
  'INSTAGRAM_ACCESS_TOKEN',
  'INSTAGRAM_USER_ID',
  'INSTAGRAM_API_VERSION',
  'INSTAGRAM_GRAPH_HOST',
]

function parseEnv(file) {
  if (!fs.existsSync(file)) throw new Error(`Arquivo ${path.basename(file)} não encontrado.`)
  const out = {}
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  return out
}

function wranglerConfigDir() {
  // Onde o `wrangler login` guarda o token OAuth (montado no contêiner para publicar).
  const candidates = [
    process.env.XDG_CONFIG_HOME && path.join(process.env.XDG_CONFIG_HOME, '.wrangler'),
    process.env.APPDATA && path.join(process.env.APPDATA, 'xdg.config', '.wrangler'),
    path.join(os.homedir(), '.config', '.wrangler'),
    path.join(os.homedir(), '.wrangler'),
  ].filter(Boolean)
  const dir = candidates.find((d) => fs.existsSync(path.join(d, 'config', 'default.toml')))
  if (!dir) throw new Error('Login do Cloudflare não encontrado. Rode `npx wrangler login` e tente de novo.')
  return dir
}

const env = parseEnv(ENV_FILE)
for (const k of [...PUBLIC_KEYS, 'SUPABASE_SERVICE_ROLE_KEY']) {
  if (!env[k]) throw new Error(`${k} ausente em .env.nuvem.`)
}
if (!/^https:\/\//.test(env.NEXT_PUBLIC_SITE_URL)) {
  throw new Error('NEXT_PUBLIC_SITE_URL em .env.nuvem precisa ser a URL pública (https://...).')
}
execSync('docker info', { stdio: 'ignore' }) // falha cedo se o Docker não estiver rodando

// 1) Cópia limpa.
fs.rmSync(WORK, { recursive: true, force: true })
fs.mkdirSync(WORK, { recursive: true })
const files = execSync('git ls-files -co --exclude-standard -z', { cwd: ROOT, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
let copied = 0
for (const rel of files) {
  if (/(^|\/)\.env(\.|$)/.test(rel) && rel !== '.env.example') continue
  const src = path.join(ROOT, rel)
  if (!fs.existsSync(src) || !fs.statSync(src).isFile()) continue
  fs.mkdirSync(path.dirname(path.join(WORK, rel)), { recursive: true })
  fs.copyFileSync(src, path.join(WORK, rel))
  copied++
}
const secrets = Object.fromEntries(SECRET_KEYS.filter((k) => env[k]).map((k) => [k, env[k]]))
fs.writeFileSync(path.join(WORK, '.segredos-worker.json'), JSON.stringify(secrets), { mode: 0o600 })
console.log(`Cópia limpa em ${WORK} (${copied} arquivos).`)

// 2) Build + publicação no contêiner. node_modules e o store do pnpm ficam em volumes do Docker
//    (reaproveitados entre publicações); o código é copiado para o disco do próprio contêiner.
const inner = [
  'set -euo pipefail',
  'mkdir -p /app && cd /src && tar --exclude=./.segredos-worker.json -cf - . | tar -xf - -C /app',
  'cd /app',
  'corepack enable >/dev/null',
  'export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1 WRANGLER_SEND_METRICS=false CI=1',
  'pnpm config set store-dir /pnpm-store >/dev/null',
  'pnpm install --frozen-lockfile',
  'pnpm exec opennextjs-cloudflare build',
  // Garantia: nenhum valor de arquivo .env embutido no Worker.
  "grep -q 'export const production = {};' .open-next/cloudflare/next-env.mjs || { echo 'ERRO: variáveis de .env embutidas no Worker'; exit 1; }",
  'pnpm exec opennextjs-cloudflare deploy -- --secrets-file /src/.segredos-worker.json',
].join('\n')

const args = [
  'run', '--rm',
  '-v', `${WORK}:/src:ro`,
  '-v', 'vetta-cf-node-modules:/app/node_modules',
  '-v', 'vetta-cf-pnpm-store:/pnpm-store',
  '-v', `${wranglerConfigDir()}:/root/.config/.wrangler`,
  ...PUBLIC_KEYS.flatMap((k) => ['-e', `${k}=${env[k]}`]),
  IMAGE, 'bash', '-c', inner,
]
try {
  console.log(`\nBuild e publicação no contêiner ${IMAGE}...`)
  execFileSync('docker', args, { stdio: 'inherit' })
  console.log(`\nPublicado: ${env.NEXT_PUBLIC_SITE_URL}`)
} finally {
  fs.rmSync(path.join(WORK, '.segredos-worker.json'), { force: true })
}
