import { expect, test } from '@playwright/test'
import { login, trackConsoleErrors, USERS } from './helpers'

test.describe('Dashboard executivo', () => {
  test('gerente vê indicadores, gráficos com tabela, ranking e filtros globais', async ({ page }) => {
    const errors = trackConsoleErrors(page)
    await login(page, USERS.gerente)

    await expect(page.getByRole('heading', { name: 'Indicadores financeiros' })).toBeVisible()
    const indicators = page.getByRole('region', { name: 'Indicadores financeiros' })
    for (const label of ['Receita bruta contratada', 'Receita recebida', 'Contas a receber', 'Despesas de manutenção', 'Outras despesas operacionais', 'Inadimplência']) {
      await expect(indicators.getByText(label, { exact: true })).toBeVisible()
    }
    await expect(indicators.getByText('Resultado operacional (competência)')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Competência', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Caixa', exact: true })).toBeVisible()
    await expect(page.getByText('Contratos pendentes')).toBeVisible()

    // Período: só os períodos do spec; a troca vai para a URL e recalcula.
    const period = page.getByLabel('Período')
    await expect(period.locator('option')).toHaveText(['Este mês', 'Mês anterior', 'Últimos 3 meses', 'Últimos 6 meses', 'Este ano', 'Personalizado'])
    await period.selectOption('6m')
    await expect(page).toHaveURL(/periodo=6m/)
    await expect(page.getByText(/Últimos 6 meses \(/).first()).toBeVisible()

    // Cada gráfico tem visão em tabela (acessibilidade).
    const revenue = page.getByRole('region', { name: 'Evolução mensal das receitas' })
    await revenue.getByRole('button', { name: 'Ver tabela: Evolução mensal das receitas' }).click()
    await expect(revenue.getByRole('table')).toBeVisible()
    await expect(revenue.getByRole('row')).toHaveCount(7) // cabeçalho + 6 meses
    for (const title of ['Evolução mensal das despesas', 'Receita × manutenção', 'Evolução da inadimplência', 'Rentabilidade por veículo', 'Distribuição das despesas por categoria']) {
      await expect(page.getByRole('region', { name: title })).toBeVisible()
    }

    // Filtro de veículo responde nos indicadores e no ranking.
    const vehicle = page.getByRole('combobox', { name: 'Veículo', exact: true })
    const firstVehicle = await vehicle.locator('option').nth(1).getAttribute('value')
    await vehicle.selectOption(firstVehicle!)
    await expect(page).toHaveURL(new RegExp(`veiculo=${firstVehicle}`))
    await expect(page).toHaveURL(/periodo=6m/)
    const ranking = page.getByRole('region', { name: 'Resultado por veículo' })
    await expect(ranking.getByRole('listitem')).toHaveCount(1)

    // Ranking abre o demonstrativo do veículo no mesmo período.
    await ranking.getByRole('link').filter({ hasText: /R\$/ }).first().click()
    await expect(page).toHaveURL(new RegExp(`/veiculos/${firstVehicle}\\?aba=financeiro&periodo=6m`))
    await expect(page.getByLabel('Período')).toHaveValue('6m')

    await page.goto('/dashboard?periodo=6m')
    await page.getByRole('combobox', { name: 'Motorista', exact: true }).selectOption({ index: 1 })
    await expect(page).toHaveURL(/motorista=/)
    await expect(page.getByText('não se aplicam a um motorista').first()).toBeVisible()
    await page.getByRole('link', { name: 'Limpar filtros' }).click()
    await expect(page).not.toHaveURL(/motorista=/)

    expect(errors).toEqual([])
  })

  test('operador vê situação da frota e alertas, sem valores financeiros', async ({ page }) => {
    await login(page, USERS.operador)
    await expect(page.getByText('Contratos pendentes')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Pagamentos atrasados' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Disponíveis para locação' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Indicadores financeiros' })).toHaveCount(0)
    await expect(page.getByLabel('Período')).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Evolução mensal das receitas' })).toHaveCount(0)
  })
})
