import { expect, test, type Page } from '@playwright/test'
import { adminClient, expectNoHorizontalOverflow, login, trackConsoleErrors, USERS } from './helpers'

const MODEL = `Carro E2E ${Date.now().toString(36)}`

test.afterAll(async () => {
  await adminClient().from('rental_simulations').delete().like('vehicle_model', 'Carro E2E %')
})

async function fillMoney(page: Page, label: string | RegExp, value: string) {
  await page.getByLabel(label).fill(value)
}

test.describe('simulações de locação', () => {
  test('cria, compara, duplica, edita e exclui simulações', async ({ page }) => {
    const errors = trackConsoleErrors(page)
    await login(page, USERS.gerente)
    await page.goto('/simulacoes')
    await expect(page.getByRole('heading', { level: 1, name: 'Simulações de locação' })).toBeVisible()
    await page.getByRole('link', { name: 'Nova simulação' }).first().click()
    await expect(page).toHaveURL(/\/simulacoes\/nova$/)

    // Exemplo de referência (o mesmo dos testes do banco): lucro de R$ 2.403,57 por mês e payback no 42º mês.
    await page.getByLabel('Modelo do veículo').fill(MODEL)
    await page.getByLabel('Ano (modelo)').fill('2023')
    await page.getByLabel('Categoria no app ou uso').fill('Uber Comfort')
    await fillMoney(page, 'Valor FIPE (R$)', '110.000,00')
    await fillMoney(page, 'Valor real de compra (R$)', '100.000,00')
    await expect(page.getByText('9,1% abaixo da FIPE.')).toBeVisible()
    await fillMoney(page, 'IPVA (por ano)', '4.000,00')
    await fillMoney(page, 'Licenciamento (por ano)', '200,00')
    await fillMoney(page, 'Seguro veicular (por ano)', '6.000,00')
    await fillMoney(page, 'Rastreador e bloqueador (por ano)', '600,00')
    await fillMoney(page, 'Troca de óleo (por ano)', '1.200,00')
    await fillMoney(page, 'Pneus (por ano)', '2.400,00')

    await page.getByRole('button', { name: 'Adicionar despesa' }).click()
    await page.getByLabel('Descrição').nth(0).fill('Lavagem')
    await page.getByLabel('Valor (R$)').nth(0).fill('50,00')
    await page.getByRole('button', { name: 'Adicionar despesa' }).click()
    await page.getByLabel('Descrição').nth(1).fill('Fundo de reserva')
    await page.getByLabel('Periodicidade').nth(1).selectOption('percentual')
    await page.getByLabel('Percentual (%)').fill('10')

    await fillMoney(page, 'Aluguel semanal (R$)', '1.000,00')
    await page.getByLabel('Dias parados por mês').fill('2')
    await expect(page.getByLabel('Desvalorização do veículo (% ao ano)')).toHaveValue('10,00')

    // Prévia calculada no banco enquanto o formulário é preenchido.
    const result = page.getByRole('complementary', { name: 'Resultado da simulação' })
    await expect(result.getByText('R$ 2.403,57').first()).toBeVisible()
    await expect(result.getByText('42º mês')).toBeVisible()
    await expect(result.getByText('2,40% ao mês sobre a compra')).toBeVisible()
    // Patrimônio no payback: R$ 100.000 de volta + veículo de R$ 69.159,01 × R$ 100.000 a 1% a.m. por 42 meses.
    await expect(result.getByText('Patrimônio no payback (mês 42)')).toBeVisible()
    await expect(result.getByText('Vantagem da locação: R$ 18.229,96 · a aplicação passa no mês 114')).toBeVisible()
    await expectNoHorizontalOverflow(page)

    await page.getByRole('button', { name: 'Salvar simulação' }).click()
    await expect(page).toHaveURL(/\/simulacoes\/[0-9a-f-]{36}$/)
    const firstUrl = page.url()
    await expect(page.getByRole('heading', { level: 1, name: `${MODEL} 2023` })).toBeVisible()
    await expect(page.getByText('42º mês')).toBeVisible()
    await expect(page.getByText('+R$ 1.403,57')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Payback e comparação com a aplicação' })).toBeVisible()
    await expect(page.getByRole('row', { name: /Fundo de reserva/ })).toContainText('R$ 405,95')
    await expect(page.getByText('R$ 615,84')).toBeVisible()

    // Comprar o veículo ou aplicar o dinheiro: patrimônio com o veículo depreciado × juros compostos.
    const wealth = page.getByRole('region', { name: 'Comprar o veículo ou aplicar o dinheiro?' })
    await expect(wealth.getByText('R$ 170.108,95').first()).toBeVisible()
    await expect(wealth.getByText('R$ 151.878,99').first()).toBeVisible()
    await expect(wealth.getByText('Vantagem da locação no payback')).toBeVisible()
    await expect(wealth.getByTestId('wealth-narrative')).toContainText('vale cerca de R$ 69.159,01 com desvalorização de 10,00% ao ano')
    await expect(wealth.getByTestId('wealth-narrative')).toContainText('No mês 114 (9 anos e 6 meses), a aplicação a ultrapassa')
    await expect(wealth.getByRole('row', { name: /^42 \(payback\)/ })).toContainText('+R$ 18.229,96')
    await expect(wealth.getByRole('row', { name: /^114 \(aplicação passa\)/ })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Patrimônio: locação × aplicação' })).toBeVisible()
    await expect(page.getByText('Desvalorização do veículo').last()).toBeVisible()
    await expectNoHorizontalOverflow(page)
    // Período dos gráficos: 3 anos não chega ao mês da virada.
    await wealth.getByLabel('Período dos gráficos').selectOption('3')
    await expect(page).toHaveURL(/anos=3$/)
    await expect(wealth.getByRole('row', { name: /^114/ })).toHaveCount(0)
    await expect(wealth.getByRole('row', { name: /^36/ })).toBeVisible()

    // Duplica com aluguel menor: rende menos que a aplicação a 1% a.m.
    await page.getByRole('link', { name: 'Duplicar' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Nova simulação (cópia)' })).toBeVisible()
    await expect(page.getByLabel('Modelo do veículo')).toHaveValue(MODEL)
    await expect(page.getByLabel('Percentual (%)')).toHaveValue('10')
    await page.getByLabel('Modelo do veículo').fill(`${MODEL} barato`)
    await fillMoney(page, 'Aluguel semanal (R$)', '500,00')
    await page.getByRole('button', { name: 'Salvar simulação' }).click()
    await expect(page).toHaveURL(/\/simulacoes\/[0-9a-f-]{36}$/)
    expect(page.url()).not.toBe(firstUrl)
    await expect(page.getByRole('heading', { level: 1, name: `${MODEL} barato 2023` })).toBeVisible()

    // Comparação: a mais rentável primeiro.
    await page.goto('/simulacoes')
    await expect(page.getByRole('region', { name: 'Rentabilidade mensal sobre o valor de compra' })).toBeVisible()
    const names = page.getByRole('link', { name: new RegExp(`^${MODEL}`) }).filter({ visible: true })
    await expect(names.first()).toContainText(`${MODEL} 2023`)
    if ((page.viewportSize()?.width ?? 0) >= 768) await expect(page.getByRole('columnheader', { name: 'Patrimônio no payback' })).toBeVisible()
    else await expect(page.getByText(/Patrimônio no payback × aplicação: \+R\$ 18\.229,96/)).toBeVisible()
    await expectNoHorizontalOverflow(page)

    // Edição: novo aluguel recalcula o resultado.
    await page.goto(`${firstUrl}/editar`)
    await expect(page.getByLabel('Valor real de compra (R$)')).toHaveValue('100.000,00')
    await fillMoney(page, 'Aluguel semanal (R$)', '1.200,00')
    await page.getByRole('button', { name: 'Salvar alterações' }).click()
    await expect(page).toHaveURL(firstUrl)
    await expect(page.getByText('42º mês')).toHaveCount(0)
    await expect(page.getByText(/aluguel R\$ 1\.200,00 por semana/)).toBeVisible()

    // Exclusão.
    await page.getByRole('button', { name: 'Excluir' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click()
    await expect(page).toHaveURL(/\/simulacoes$/)
    await expect(page.getByRole('link', { name: `${MODEL} 2023` }).filter({ visible: true })).toHaveCount(0)

    expect(errors).toEqual([])
  })

  test('valida os campos obrigatórios', async ({ page }) => {
    await login(page, USERS.admin)
    await page.goto('/simulacoes/nova')
    await page.getByRole('button', { name: 'Salvar simulação' }).click()
    await expect(page.getByText('Informe o modelo do veículo.')).toBeVisible()
    await expect(page.getByText('Informe o valor de compra.')).toBeVisible()
    await expect(page.getByText('Informe o aluguel semanal.')).toBeVisible()
    await expect(page).toHaveURL(/\/simulacoes\/nova$/)
  })
})
