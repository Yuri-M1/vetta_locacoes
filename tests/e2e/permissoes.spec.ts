import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow, login, trackConsoleErrors, USERS } from './helpers'

test.describe('permissões e navegação', () => {
  test('operador não vê nem acessa áreas restritas', async ({ page, isMobile }) => {
    await login(page, USERS.operador)
    const nav = page.getByRole('navigation', { name: 'Navegação principal' }).filter({ visible: true })
    await expect(nav.getByRole('link', { name: 'Motoristas' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Financeiro' })).toHaveCount(0)

    if (isMobile) {
      await nav.getByRole('button', { name: 'Mais' }).click()
      const sheet = page.getByRole('dialog', { name: 'Mais opções' })
      await expect(sheet.getByRole('link', { name: 'Configurações' })).toBeVisible()
      await expect(sheet.getByRole('link', { name: 'Relatórios' })).toHaveCount(0)
      await page.keyboard.press('Escape')
    }

    for (const path of ['/financeiro', '/financeiro/receber', '/financeiro/despesas/nova', '/relatorios', '/relatorios/exportar?formato=pdf', '/configuracoes/empresa', '/configuracoes/usuarios', '/configuracoes/contratos', '/simulacoes', '/simulacoes/nova']) {
      await page.goto(path)
      await expect(page, `${path} deve ser bloqueado`).toHaveURL(/\/sem-permissao/)
    }
    await page.goto('/configuracoes')
    await expect(page.getByRole('link', { name: /Dados da empresa/ })).toHaveCount(0)
  })

  test('gerente acessa financeiro, mas não configurações administrativas', async ({ page }) => {
    await login(page, USERS.gerente)
    await page.goto('/financeiro')
    await expect(page.getByRole('heading', { name: 'Financeiro' })).toBeVisible()
    await page.goto('/configuracoes/usuarios')
    await expect(page).toHaveURL(/\/sem-permissao/)
  })

  test('administrador navega por todos os módulos sem erros e sem rolagem horizontal', async ({ page, isMobile }) => {
    const errors = trackConsoleErrors(page)
    await login(page, USERS.admin)
    await expect(page.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible()
    await expect(page.getByText('Vencimentos', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: /Frota/ })).toBeVisible()

    if (isMobile) {
      await expect(page.getByRole('navigation', { name: 'Navegação principal' }).filter({ visible: true }).getByRole('button', { name: 'Mais' })).toBeVisible()
    } else {
      await expect(page.locator('aside').getByRole('link', { name: 'Configurações' })).toBeVisible()
    }

    const paths = ['/dashboard', '/motoristas', '/veiculos', '/locacoes', '/financeiro', '/manutencao', '/contratos', '/vistorias', '/relatorios', '/configuracoes', '/configuracoes/empresa', '/configuracoes/usuarios', '/configuracoes/categorias-manutencao', '/motoristas/novo', '/veiculos/novo', '/locacoes/nova', '/perfil',
      '/financeiro/receber', '/financeiro/recebimentos', '/financeiro/despesas', '/financeiro/despesas/nova', '/financeiro/caucoes', '/manutencao/nova', '/configuracoes/contratos', '/simulacoes', '/simulacoes/nova']
    for (const path of paths) {
      await page.goto(path)
      await expect(page).toHaveURL(new RegExp(`${path}$`))
      await expect(page.locator('h1')).toBeVisible()
      await expectNoHorizontalOverflow(page)
    }
    expect(errors).toEqual([])
  })

  test('alvos de toque da navegação inferior têm pelo menos 44px', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'somente celular')
    await login(page, USERS.admin)
    const items = page.getByRole('navigation', { name: 'Navegação principal' }).filter({ visible: true }).locator('a, button')
    const count = await items.count()
    expect(count).toBe(6)
    for (let i = 0; i < count; i++) {
      const box = await items.nth(i).boundingBox()
      expect(box!.height).toBeGreaterThanOrEqual(44)
      expect(box!.width).toBeGreaterThanOrEqual(44)
    }
  })
})
