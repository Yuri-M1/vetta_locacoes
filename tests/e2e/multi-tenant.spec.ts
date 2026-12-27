import { expect, test } from '@playwright/test'
import { adminClient, expectNoHorizontalOverflow, gotoReady, login, randomDigits, trackConsoleErrors, USERS } from './helpers'

/*
 * Multi-tenant (26/12/2026): landing, cadastro com 7 dias de teste, isolamento entre
 * locadoras, bloqueio depois do teste e liberação pelo painel da plataforma.
 */

const created = { users: [] as string[], tenants: [] as string[] }

test.afterAll(async () => {
  const admin = adminClient()
  // Primeiro a locadora (cascata nos dados e perfis), depois as contas do Auth.
  if (created.tenants.length) {
    const { error } = await admin.from('tenants').delete().in('id', created.tenants)
    if (error) throw error
  }
  for (const id of created.users) await admin.auth.admin.deleteUser(id)
})

test('visitante vai para a landing; cadastro e páginas legais abrem sem login', async ({ page, request }) => {
  const errors = trackConsoleErrors(page)
  const root = await request.get('/', { maxRedirects: 0 })
  expect(root.status()).toBe(307)
  expect(root.headers().location).toBe('https://landing.rodatrampo.com')
  await gotoReady(page, '/cadastro')
  await expect(page.getByRole('heading', { name: 'Crie a conta da sua locadora' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Começar 7 dias grátis/ })).toBeVisible()
  await expectNoHorizontalOverflow(page)
  for (const path of ['/termos', '/privacidade']) {
    await gotoReady(page, path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  }
  expect(errors).toEqual([])
})

test('cadastro, isolamento, bloqueio após o teste e liberação pela plataforma', async ({ page, browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'um cadastro basta; o celular é coberto pela página inicial')
  test.setTimeout(120_000)
  const admin = adminClient()
  const email = `locadora.${randomDigits(8)}@teste.local`
  const company = `Locadora E2E ${randomDigits(4)}`

  // Cadastro
  await gotoReady(page, '/cadastro')
  await page.getByLabel('Nome da locadora').fill(company)
  await page.getByLabel('Seu nome').fill('Dona da Locadora')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill('Teste1234')
  await page.getByRole('button', { name: /Começar 7 dias grátis/ }).click()
  await expect(page.getByText('É preciso aceitar os termos', { exact: false })).toBeVisible()
  await page.getByLabel(/Li e aceito/).check()
  await page.getByRole('button', { name: /Começar 7 dias grátis/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 })
  await expect(page.getByTestId('subscription-banner')).toContainText('Teste gratuito: termina em 7 dias')
  await expect(page.getByTestId('tenant-name')).toHaveText(company)

  const { data: tenant } = await admin.from('tenants').select('id, name, trial_ends_at').eq('owner_email', email).single()
  expect(tenant?.name).toBe(company)
  created.tenants.push(tenant!.id)
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const user = users.users.find((u) => u.email === email)
  if (user) created.users.push(user.id)

  // Isolamento: a locadora nova não vê a frota de demonstração
  const { data: demoVehicle } = await admin.from('vehicles').select('id, plate').eq('tenant_id', '00000000-0000-4000-a000-000000000001').limit(1).single()
  await gotoReady(page, '/veiculos')
  await expect(page.getByText(demoVehicle!.plate)).toHaveCount(0)
  const res = await page.goto(`/veiculos/${demoVehicle!.id}`)
  expect([200, 404]).toContain(res?.status())
  await expect(page.getByText(demoVehicle!.plate)).toHaveCount(0)
  await gotoReady(page, '/configuracoes/empresa')
  await expect(page.getByLabel(/Nome fantasia/)).toHaveValue(company)

  // Fim do teste sem pagamento: acesso bloqueado
  await admin.from('tenants').update({ trial_ends_at: new Date(Date.now() - 60_000).toISOString() }).eq('id', tenant!.id)
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/assinatura$/)
  await expect(page.getByRole('heading', { name: 'Seu período de teste terminou' })).toBeVisible()
  await expect(page.getByTestId('subscription-state')).toHaveText('Teste encerrado')
  // Sem Asaas configurado (ambiente local): instruções manuais, nenhum pagamento online simulado.
  await expect(page.getByRole('heading', { name: 'Como pagar' })).toBeVisible()
  await expect(page.getByTestId('auto-billing')).toHaveCount(0)
  await page.goto('/veiculos')
  await expect(page).toHaveURL(/\/assinatura$/)

  // Painel da plataforma: vê a locadora e registra o pagamento
  const context = await browser.newContext()
  const platform = await context.newPage()
  await login(platform, USERS.plataforma)
  await expect(platform).toHaveURL(/\/admin$/)
  await expect(platform.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await gotoReady(platform, `/admin/locadoras?q=${encodeURIComponent(company)}`)
  await platform.getByRole('link', { name: company }).click()
  await expect(platform.getByRole('heading', { name: company })).toBeVisible()
  await expect(platform.getByText('Teste encerrado').first()).toBeVisible()
  await expect(platform.getByText(/Asaas não configurado/)).toBeVisible()
  await platform.getByRole('button', { name: 'Registrar pagamento' }).click()
  const dialog = platform.getByRole('dialog', { name: 'Registrar pagamento' })
  // Sugestão = 1 veículo (mínimo) × R$ 29,90.
  await expect(dialog.getByLabel(/Valor pago/)).toHaveValue('29,90')
  await dialog.getByRole('button', { name: 'Registrar pagamento' }).click()
  await expect(platform.getByText(/Pagamento registrado/)).toBeVisible()
  await expect(platform.getByText('Em dia').first()).toBeVisible()
  // A plataforma não abre as telas das locadoras
  await platform.goto('/veiculos')
  await expect(platform).toHaveURL(/\/admin$/)
  await context.close()

  // Locadora volta a ter acesso
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByTestId('subscription-banner')).toHaveCount(0)
})

test('locadora não acessa o painel da plataforma', async ({ page }) => {
  await login(page, USERS.admin)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/dashboard/)
})
