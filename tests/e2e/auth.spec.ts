import { expect, test } from '@playwright/test'
import { adminClient, DEMO_TENANT, expectNoHorizontalOverflow, login, trackConsoleErrors, USERS, waitForEmail } from './helpers'

test.describe('autenticação', () => {
  test('rota interna sem sessão redireciona para o login preservando o destino', async ({ page }) => {
    await page.goto('/configuracoes')
    await expect(page).toHaveURL(/\/login\?next=%2Fconfiguracoes/)
    await expect(page.getByRole('heading', { name: 'Acesse sua conta' })).toBeVisible()
    await expect(page.getByRole('img', { name: 'Rodatrampo' })).toBeVisible()
    await expectNoHorizontalOverflow(page)
  })

  test('senha incorreta mostra erro sem revelar se o e-mail existe', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('E-mail').fill(USERS.admin)
    await page.getByLabel('Senha', { exact: true }).fill('SenhaErrada1')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })

  test('validação do formulário no cliente', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByText('Informe um e-mail válido.')).toBeVisible()
    await expect(page.getByText('Informe a senha.')).toBeVisible()
  })

  test('login, retorno ao destino solicitado e logout', async ({ page }) => {
    const errors = trackConsoleErrors(page)
    await page.goto('/perfil')
    await page.getByLabel('E-mail').fill(USERS.admin)
    await page.getByLabel('Senha', { exact: true }).fill('Vetta@Demo2026')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/perfil$/)
    await expect(page.getByRole('heading', { name: 'Meu perfil' })).toBeVisible()

    // Logout pelo menu da conta
    await page.getByRole('button', { name: 'Menu da conta' }).click()
    await page.getByRole('menuitem', { name: 'Sair' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/login/)
    expect(errors).toEqual([])
  })

  test('usuário logado que abre /login vai para o painel', async ({ page }) => {
    await login(page, USERS.gerente)
    await page.goto('/login')
    await expect(page).toHaveURL(/\/dashboard/)
  })

  test('link de e-mail expirado volta para pedir um novo', async ({ page }) => {
    await page.goto('/?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
    await expect(page).toHaveURL(/\/recuperar-senha\?erro=link-expirado/)
    await expect(page.getByText(/O link expirou ou já foi usado/)).toBeVisible()
    await page.goto('/login?error=access_denied&error_code=otp_disabled')
    await expect(page).toHaveURL(/\/recuperar-senha\?erro=link-invalido/)
  })

  test('recuperação de senha por e-mail (fluxo completo)', async ({ page }, testInfo) => {
    const admin = adminClient()
    const email = `recuperacao-${testInfo.project.name}-${Date.now()}@vetta.demo`
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: 'Inicial123',
      email_confirm: true,
      user_metadata: { full_name: 'Teste Recuperação (DEMO)' },
      app_metadata: { role: 'operador', tenant_id: DEMO_TENANT },
    })
    expect(error).toBeNull()

    try {
      const since = new Date(Date.now() - 5_000)
      await page.goto('/recuperar-senha')
      await page.getByLabel('E-mail').fill(email)
      await page.getByRole('button', { name: 'Enviar link' }).click()
      await expect(page.getByText(/Se o e-mail estiver cadastrado/)).toBeVisible()

      const html = await waitForEmail(email, 'redefinição de senha', since)
      const link = html.match(/href="([^"]*\/auth\/confirm[^"]*)"/)?.[1]?.replaceAll('&amp;', '&')
      expect(link, 'link de redefinição presente no e-mail').toBeTruthy()
      // Visual do Rodatrampo e link também em texto (para copiar se o botão não abrir)
      expect(html).toContain('/brand/rodatrampo-logo-email.png')
      expect(html).toContain('Toda roda no controle.')
      expect(html).toContain('Vetta Locações (CNPJ 41.221.432/0001-00)')
      expect(html).toContain('Se o botão não funcionar')

      await page.goto(link!)
      await expect(page).toHaveURL(/\/redefinir-senha/)
      await page.getByLabel('Nova senha', { exact: true }).fill('NovaSenha123')
      await page.getByLabel('Confirme a nova senha').fill('NovaSenha123')
      await page.getByRole('button', { name: 'Salvar nova senha' }).click()
      await expect(page).toHaveURL(/\/dashboard/)

      // Link já utilizado não pode ser reaproveitado
      await page.context().clearCookies()
      await page.goto(link!)
      await expect(page).toHaveURL(/\/recuperar-senha\?erro=link-invalido/)

      await login(page, email, 'NovaSenha123')
    } finally {
      await admin.auth.admin.deleteUser(data.user!.id)
    }
  })
})
