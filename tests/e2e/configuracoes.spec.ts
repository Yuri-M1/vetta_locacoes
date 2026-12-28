import { expect, test } from '@playwright/test'
import { adminClient, gotoReady, login, USERS } from './helpers'

test.describe('configurações', () => {
  test('dados da empresa: valida CNPJ, salva e persiste', async ({ page }) => {
    await login(page, USERS.admin)
    await gotoReady(page, '/configuracoes/empresa')

    await page.getByLabel(/Razão social/).fill('Frota Exemplo Locações Ltda (DEMO)')
    await page.getByLabel(/^CNPJ/).fill('11222333000182')
    await page.getByLabel(/^CNPJ/).blur()
    await expect(page.getByText('CNPJ inválido.')).toBeVisible()

    // CNPJ alfanumérico válido + máscara
    await page.getByLabel(/^CNPJ/).fill('12abc34501de35')
    await expect(page.getByLabel(/^CNPJ/)).toHaveValue('12.ABC.345/01DE-35')
    await page.getByLabel('Telefone').fill('11987654321')
    await expect(page.getByLabel('Telefone')).toHaveValue('(11) 98765-4321')
    await page.getByLabel('Tipo de chave Pix').selectOption('email')
    await page.getByLabel('Chave Pix', { exact: true }).fill('financeiro@vetta.demo')
    await page.getByLabel('Multa por atraso (%)').fill('2,5')

    await page.getByRole('button', { name: 'Salvar alterações' }).click()
    await expect(page.getByText('Dados da empresa salvos.')).toBeVisible()

    await page.reload()
    await expect(page.getByLabel(/Razão social/)).toHaveValue('Frota Exemplo Locações Ltda (DEMO)')
    await expect(page.getByLabel(/^CNPJ/)).toHaveValue('12.ABC.345/01DE-35')
    await expect(page.getByLabel('Telefone')).toHaveValue('(11) 98765-4321')
    await expect(page.getByLabel('Multa por atraso (%)')).toHaveValue('2,50')
  })

  test('usuários: cria operador com senha provisória, que consegue entrar; desativação bloqueia o acesso', async ({ page, browser }, testInfo) => {
    const email = `novo-${testInfo.project.name}-${Date.now()}@vetta.demo`
    await login(page, USERS.admin)
    await page.goto('/configuracoes/usuarios')
    await page.getByRole('button', { name: 'Novo usuário' }).click()
    const dialog = page.getByRole('dialog', { name: 'Novo usuário' })
    await dialog.getByLabel(/Nome completo/).fill('Novo Operador (DEMO)')
    await dialog.getByLabel(/E-mail/).fill(email)
    await dialog.getByText('Definir uma senha provisória agora').click()
    await dialog.getByLabel(/Senha provisória/).fill('Provisoria123')
    await dialog.getByRole('button', { name: 'Criar usuário' }).click()
    await expect(page.getByText(/Usuário criado/)).toBeVisible()
    await expect(page.getByText(email)).toBeVisible()

    // O novo usuário entra com o papel de operador
    const ctx = await browser.newContext({ viewport: page.viewportSize()! })
    const userPage = await ctx.newPage()
    await login(userPage, email, 'Provisoria123')
    await userPage.goto('/financeiro')
    await expect(userPage).toHaveURL(/\/sem-permissao/)

    // Administrador desativa o usuário
    const card = page.getByRole('listitem').filter({ hasText: email })
    await card.getByRole('button', { name: 'Desativar' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Desativar' }).click()
    await expect(page.getByText('Acesso desativado.')).toBeVisible()

    // Sessão existente perde acesso aos dados e novo login é recusado
    await userPage.goto('/dashboard')
    await expect(userPage).toHaveURL(/\/auth\/conta-inativa|\/login/)
    await userPage.context().clearCookies()
    await userPage.goto('/login')
    await userPage.getByLabel('E-mail').fill(email)
    await userPage.getByLabel('Senha', { exact: true }).fill('Provisoria123')
    await userPage.getByRole('button', { name: 'Entrar' }).click()
    await expect(userPage.getByText(/acesso está desativado/)).toBeVisible()
    await ctx.close()

    const admin = adminClient()
    const { data } = await admin.auth.admin.listUsers({ perPage: 1000 })
    const created = data.users.find((u) => u.email === email)
    if (created) await admin.auth.admin.deleteUser(created.id)
  })

  test('administrador não consegue desativar nem rebaixar a si mesmo', async ({ page }) => {
    await login(page, USERS.admin)
    await page.goto('/configuracoes/usuarios')
    const me = page.getByRole('listitem').filter({ hasText: '(você)' })
    await expect(me.getByRole('button', { name: 'Desativar' })).toHaveCount(0)
    await expect(me.getByRole('combobox')).toHaveCount(0)
  })

  test('recebimentos pelo Asaas: não conectado, recusa chave fora do formato; só o administrador acessa', async ({ page }) => {
    await login(page, USERS.admin)
    await gotoReady(page, '/configuracoes')
    await page.getByRole('link', { name: /Recebimentos pelo Asaas/ }).click()
    await expect(page.getByRole('heading', { name: 'Recebimentos pelo Asaas' })).toBeVisible()
    await expect(page.getByText('Não conectado')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Últimas cobranças no Asaas' })).toBeVisible()

    const form = page.getByTestId('asaas-connect-form')
    await form.getByLabel(/Chave da API do Asaas/).fill('chave-sem-prefixo')
    await form.getByRole('button', { name: 'Conectar o Asaas' }).click()
    await expect(form.getByText(/Cole a chave completa/)).toBeVisible()
    await expect(page.getByText('Não conectado')).toBeVisible()

    await page.context().clearCookies()
    await login(page, USERS.gerente)
    await page.goto('/configuracoes/asaas')
    await expect(page).toHaveURL(/\/sem-permissao/)
  })
})
