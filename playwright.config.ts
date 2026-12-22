import { defineConfig, devices } from '@playwright/test'
import { E2E_WHATSAPP_APP_SECRET, E2E_WHATSAPP_VERIFY_TOKEN } from './tests/e2e/helpers'

// Carrega .env.local (chave de serviço local usada para criar/remover usuários de teste)
try {
  process.loadEnvFile('.env.local')
} catch {}

/**
 * Testes E2E contra o Supabase LOCAL (pnpm db:start && pnpm db:usuarios-demo).
 * Projetos: celular 360px (prioritário) e desktop.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://localhost:3000',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'celular-360',
      use: { ...devices['Galaxy S9+'], viewport: { width: 360, height: 740 }, browserName: 'chromium' },
    },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 860 } } },
  ],
  webServer: {
    command: 'pnpm start',
    url: 'http://localhost:3000/login',
    reuseExistingServer: !process.env.CI,
    // Webhook da Meta com segredos de TESTE (o WhatsApp em si continua não configurado: nada é enviado).
    env: { WHATSAPP_APP_SECRET: E2E_WHATSAPP_APP_SECRET, WHATSAPP_WEBHOOK_VERIFY_TOKEN: E2E_WHATSAPP_VERIFY_TOKEN },
    timeout: 120_000,
  },
})
