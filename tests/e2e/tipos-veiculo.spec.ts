import { expect, test } from '@playwright/test'
import { adminClient, DEMO_TENANT, gotoReady, login, randomDigits, randomPlate, trackConsoleErrors, USERS, expectNoHorizontalOverflow } from './helpers'

/* Rodatrampo (23/12/2026): tipos de veículo configuráveis, moto no cadastro, simulações por tipo e marca. */

const created = { types: [] as string[], vehicles: [] as string[], simulations: [] as string[] }

async function typeId(name: string) {
  const { data, error } = await adminClient().from('vehicle_types').select('id').eq('tenant_id', DEMO_TENANT).eq('name', name).single()
  if (error) throw error
  return data.id
}

test.afterAll(async () => {
  const admin = adminClient()
  if (created.simulations.length) await admin.from('rental_simulations').delete().in('id', created.simulations)
  if (created.vehicles.length) await admin.from('vehicles').delete().in('id', created.vehicles)
  if (created.types.length) await admin.from('vehicle_types').delete().in('id', created.types)
})

test.describe('tipos de veículo e marca Rodatrampo', () => {
  test('tela de acesso mostra a marca, o slogan e o crédito da Vetta', async ({ page }) => {
    await gotoReady(page, '/login')
    await expect(page.getByRole('img', { name: 'Rodatrampo' })).toBeVisible()
    await expect(page.getByText('Toda roda no controle.')).toBeVisible()
    await expect(page.getByText(/desenvolvido pela Vetta Locações \(CNPJ 41\.221\.432\/0001-00\), que detém todos os direitos autorais/)).toBeVisible()
    await expect(page).toHaveTitle(/Rodatrampo/)
  })

  test('crédito da Vetta no menu lateral (computador) ou no menu Mais (celular)', async ({ page }, testInfo) => {
    await login(page, USERS.operador)
    if (testInfo.project.name === 'desktop') {
      await expect(page.getByRole('complementary').getByText(/desenvolvido pela Vetta Locações/)).toBeVisible()
    } else {
      await page.getByRole('button', { name: 'Mais' }).click()
      await expect(page.getByRole('dialog').getByText(/desenvolvido pela Vetta Locações \(CNPJ 41\.221\.432\/0001-00\)/)).toBeVisible()
    }
  })

  test('gerente cria um tipo; operador só consulta', async ({ page, browser }) => {
    const errors = trackConsoleErrors(page)
    const name = `Caminhão leve E2E ${randomDigits(4)}`
    await login(page, USERS.gerente)
    await gotoReady(page, '/configuracoes')
    await page.getByRole('link', { name: /Tipos de veículo/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Tipos de veículo' })).toBeVisible()
    for (const t of ['Veículo de passeio', 'Moto', 'Veículo utilitário']) await expect(page.getByText(t, { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Novo tipo' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Criar tipo' }).click()
    await expect(dialog.getByText('Informe o nome.')).toBeVisible()
    await dialog.getByLabel(/^Nome/).fill(name)
    await dialog.getByLabel(/^Categoria base/).selectOption('caminhao')
    await dialog.getByLabel(/^Ordem na lista/).fill('90')
    await dialog.getByRole('button', { name: 'Criar tipo' }).click()
    await expect(page.getByText('Tipo de veículo criado.')).toBeVisible()
    await expect(page.getByText(name, { exact: true })).toBeVisible()
    created.types.push(await typeId(name))

    await page.getByRole('switch', { name: `Desativar ${name}` }).click()
    await expect(page.getByText(/Tipo de veículo desativado/)).toBeVisible()
    await expect(page.getByText('Inativo', { exact: true })).toBeVisible()
    await expectNoHorizontalOverflow(page)
    expect(errors).toEqual([])

    const ctx = await browser.newContext()
    const op = await ctx.newPage()
    await login(op, USERS.operador)
    await gotoReady(op, '/configuracoes/tipos-veiculo')
    await expect(op.getByText('Moto', { exact: true })).toBeVisible()
    await expect(op.getByRole('button', { name: 'Novo tipo' })).toHaveCount(0)
    await expect(op.getByRole('switch')).toHaveCount(0)
    await ctx.close()
  })

  test('operador cadastra uma moto e filtra a frota por tipo', async ({ page }) => {
    const plate = randomPlate()
    await login(page, USERS.operador)
    await gotoReady(page, '/veiculos/novo')
    await expect(page.getByLabel(/^Tipo de veículo/)).toHaveValue(await typeId('Veículo de passeio'))
    await page.getByLabel(/^Tipo de veículo/).selectOption({ label: 'Moto' })
    await expect(page.getByLabel(/^Modelo/)).toHaveAttribute('placeholder', 'Ex.: CG 160')
    await page.getByLabel(/^Marca/).fill('Honda')
    await page.getByLabel(/^Modelo/).fill('CG 160 Fan')
    await page.getByLabel(/^Ano de fabricação/).fill('2025')
    await page.getByLabel(/^Ano\/modelo/).fill('2025')
    await page.getByLabel(/^Placa/).fill(plate)
    await page.getByLabel(/^Cor/).fill('Vermelha')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByRole('button', { name: 'Cadastrar veículo' }).click()
    await expect(page).toHaveURL(/\/veiculos\/[0-9a-f-]{36}\?aba=fotos/)
    created.vehicles.push(page.url().match(/veiculos\/([0-9a-f-]{36})/)![1])
    await expect(page.getByText(/^Moto · /)).toBeVisible()

    await gotoReady(page, '/veiculos')
    await page.getByRole('group', { name: 'Tipo de veículo' }).getByRole('button', { name: 'Moto', exact: true }).click()
    await expect(page).toHaveURL(/tipo=/)
    await expect(page.getByRole('link', { name: /Honda CG 160 Fan/ }).filter({ visible: true }).first()).toBeVisible()
    await page.getByRole('group', { name: 'Tipo de veículo' }).getByRole('button', { name: 'Veículo utilitário', exact: true }).click()
    await expect(page.getByRole('link', { name: /Honda CG 160 Fan/ }).filter({ visible: true })).toHaveCount(0)
  })

  test('simulações comparadas por tipo; busca FIPE na tabela de motos', async ({ page }) => {
    const admin = adminClient()
    const tag = randomDigits(4)
    const base = { app_category: 'iFood', idle_days_month: 2, ipva_annual: 0, licensing_annual: 0 }
    const { data, error } = await admin.from('rental_simulations').insert([
      { ...base, vehicle_model: `Moto E2E ${tag}`, model_year: 2025, fipe_value: 18000, purchase_price: 17000, weekly_rent: 280, vehicle_type_id: await typeId('Moto') },
      { ...base, vehicle_model: `Carro E2E ${tag}`, model_year: 2024, fipe_value: 90000, purchase_price: 85000, weekly_rent: 800, app_category: 'Uber', vehicle_type_id: await typeId('Veículo de passeio') },
    ]).select('id')
    if (error) throw error
    created.simulations.push(...data.map((s) => s.id))

    await login(page, USERS.gerente)
    await gotoReady(page, '/simulacoes')
    const summary = page.getByRole('region', { name: 'Comparação por tipo de veículo' })
    await expect(summary.getByRole('link', { name: 'Moto' })).toBeVisible()
    await expect(summary.getByRole('link', { name: 'Veículo de passeio' })).toBeVisible()
    await summary.getByRole('link', { name: 'Moto' }).click()
    await expect(page).toHaveURL(/tipo=/)
    await expect(page.getByRole('link', { name: new RegExp(`Moto E2E ${tag}`) }).filter({ visible: true }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: new RegExp(`Carro E2E ${tag}`) }).filter({ visible: true })).toHaveCount(0)
    await expectNoHorizontalOverflow(page)

    await gotoReady(page, '/simulacoes/nova')
    await page.getByLabel(/^Tipo de veículo/).selectOption({ label: 'Moto' })
    await expect(page.getByText('Consulta a tabela FIPE de motos na internet')).toBeVisible()
    await expect(page.getByLabel(/^Modelo do veículo/)).toHaveAttribute('placeholder', 'Ex.: Honda CG 160 Fan')
  })
})
