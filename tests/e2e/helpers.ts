import { expect, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

export const DEMO_PASSWORD = 'Vetta@Demo2026'
export const USERS = {
  admin: 'admin@vetta.demo',
  gerente: 'gerente@vetta.demo',
  operador: 'operador@vetta.demo',
  plataforma: 'plataforma@vetta.demo',
} as const

/** Segredos fictícios do webhook da Meta, só para os testes (passados ao servidor em playwright.config.ts). */
export const E2E_WHATSAPP_APP_SECRET = 'e2e-app-secret-somente-teste'
export const E2E_WHATSAPP_VERIFY_TOKEN = 'e2e-verify-token-somente-teste'

export const DEMO_TENANT = '00000000-0000-4000-a000-000000000001'
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321'
export const MAILPIT_URL = 'http://127.0.0.1:54324'

export function adminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY ausente (rode com --env-file ou exporte a variável).')
  // Registros criados pelos testes pertencem à locadora de demonstração (Vetta Locações): o banco usa
  // este cabeçalho como locadora padrão só quando a chamada vem da service role.
  return createClient(SUPABASE_URL, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { 'x-rodatrampo-tenant': DEMO_TENANT } },
  })
}

export async function login(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  // O administrador da plataforma passa por /dashboard e é levado na hora a /admin.
  await expect(page).toHaveURL(/\/(dashboard|admin)/)
}

/** Coleta erros de console e falhas de página durante o teste. */
export function trackConsoleErrors(page: Page) {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(err.message))
  return errors
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow, 'a página não deve ter rolagem horizontal').toBeLessThanOrEqual(0)
}

/** Aguarda um e-mail no Mailpit (SMTP local do Supabase) e retorna o HTML. */
export async function waitForEmail(to: string, subjectIncludes: string, since: Date) {
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)
    const data = (await res.json()) as { messages: { ID: string; Subject: string; Created: string }[] }
    const msg = data.messages.find((m) => m.Subject.toLowerCase().includes(subjectIncludes.toLowerCase()) && new Date(m.Created) >= since)
    if (msg) {
      const full = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${msg.ID}`)).json()) as { HTML: string }
      return full.HTML
    }
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error(`E-mail "${subjectIncludes}" para ${to} não chegou.`)
}

/** Abre a página e espera a hidratação (evita digitar antes de o React assumir o formulário). */
export async function gotoReady(page: Page, url: string) {
  await page.goto(url)
  await page.waitForLoadState('networkidle')
}

/** CPF válido aleatório (dados de teste, nunca de pessoas reais). */
export function randomCpf(): string {
  for (;;) {
    const base = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10))
    if (new Set(base).size === 1) continue
    const dv = (digits: number[]) => {
      const sum = digits.reduce((acc, d, i) => acc + d * (digits.length + 1 - i), 0)
      const r = (sum * 10) % 11
      return r === 10 ? 0 : r
    }
    const d1 = dv(base)
    const d2 = dv([...base, d1])
    return [...base, d1, d2].join('')
  }
}

export const randomDigits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('')
const randomLetter = () => String.fromCharCode(65 + Math.floor(Math.random() * 26))
/** Placa Mercosul iniciada por "QZ" para não colidir com o seed. */
export const randomPlate = () => `QZ${randomLetter()}${randomDigits(1)}${randomLetter()}${randomDigits(2)}`

/** Mesma data um mês depois, com ajuste ao fim do mês (como o PostgreSQL): fim do 1º período mensal. */
export function monthAfterBR(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m, Math.min(d, lastDay))).toISOString().slice(0, 10)
}

/** Data de hoje (AAAA-MM-DD) no fuso de São Paulo, deslocada em dias. */
export function dayBR(offset = 0): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  const [y, m, d] = today.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10)
}
