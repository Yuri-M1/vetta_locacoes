import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { adminClient, gotoReady, login, randomCpf, randomDigits, randomPlate, trackConsoleErrors, USERS } from './helpers'

const PHOTO = path.resolve('tests/e2e/fixtures/foto-teste.jpg')
const SEED_DRIVER = 'd0000000-0000-4000-8000-000000000001'
const SEED_VEHICLE = 'a0000000-0000-4000-8000-000000000001'


const visibleLink = (page: Page, name: string | RegExp) => page.getByRole('link', { name }).filter({ visible: true }).first()

const created = { drivers: [] as string[], vehicles: [] as string[], categories: [] as string[] }

test.afterAll(async () => {
  const admin = adminClient()
  for (const id of created.drivers) {
    const { data: files } = await admin.from('driver_documents').select('storage_path, thumb_path').eq('driver_id', id)
    const paths = (files ?? []).flatMap((f) => [f.storage_path, f.thumb_path]).filter((p): p is string => Boolean(p))
    if (paths.length) await admin.storage.from('drivers').remove(paths)
    await admin.from('driver_documents').delete().eq('driver_id', id)
    await admin.from('drivers').delete().eq('id', id)
  }
  for (const id of created.vehicles) {
    for (const table of ['vehicle_photos', 'vehicle_documents'] as const) {
      const { data: files } = await admin.from(table).select('storage_path, thumb_path').eq('vehicle_id', id)
      const paths = (files ?? []).flatMap((f) => [f.storage_path, f.thumb_path]).filter((p): p is string => Boolean(p))
      if (paths.length) await admin.storage.from('vehicles').remove(paths)
      await admin.from(table).delete().eq('vehicle_id', id)
    }
    await admin.from('vehicles').delete().eq('id', id)
  }
  if (created.categories.length) await admin.from('maintenance_categories').delete().in('id', created.categories)
})

test.describe('cadastros', () => {
  test('motorista: cadastro em etapas, documento pela galeria, busca e filtro', async ({ page }) => {
    const errors = trackConsoleErrors(page)
    const cpf = randomCpf()
    const name = `Teste E2E ${randomDigits(5)}`
    await login(page, USERS.admin)
    await gotoReady(page, '/motoristas/novo')

    // Etapa 1: valida antes de avançar
    await page.getByLabel(/Nome completo/).fill(name)
    await page.getByLabel(/^CPF/).fill('52998224724')
    await page.getByLabel(/Data de nascimento/).fill('1990-05-10')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText('CPF inválido.')).toBeVisible()
    await page.getByLabel(/^CPF/).fill(cpf)
    await expect(page.getByText('CPF inválido.')).toHaveCount(0)
    await expect(page.getByLabel(/^CPF/)).toHaveValue(`${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`)
    await page.getByRole('button', { name: 'Continuar' }).click()

    // Etapa 2
    await expect(page.getByRole('heading', { name: 'Contato e endereço' })).toBeVisible()
    await page.getByLabel(/^Celular/).fill('11987654321')
    await page.getByRole('button', { name: 'Continuar' }).click()

    // Etapa 3
    await expect(page.getByRole('heading', { name: 'CNH' })).toBeVisible()
    await page.getByLabel(/Número da CNH/).fill(`9${randomDigits(10)}`)
    await page.getByLabel(/^Validade/).fill('2031-01-31')
    await page.getByRole('button', { name: 'Continuar' }).click()

    // Etapa 4
    await expect(page.getByRole('heading', { name: 'Profissional' })).toBeVisible()
    await page.getByRole('button', { name: 'Cadastrar motorista' }).click()

    await expect(page).toHaveURL(/\/motoristas\/[0-9a-f-]{36}\?aba=documentos/)
    created.drivers.push(page.url().match(/motoristas\/([0-9a-f-]{36})/)![1])
    await expect(page.getByRole('heading', { name })).toBeVisible()

    // Documento: CNH (frente) pela galeria
    await page.getByLabel('Tipo').selectOption('cnh_frente')
    await page.getByLabel('Escolher arquivo').setInputFiles(PHOTO)
    await expect(page.getByText('Arquivo enviado.')).toBeVisible({ timeout: 20_000 })
    const thumb = page.getByRole('button', { name: 'Ampliar CNH (frente)' })
    await expect(thumb).toBeVisible()
    await thumb.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')

    // Histórico registra cadastro e documento
    await page.getByRole('tab', { name: 'Histórico' }).click()
    await expect(page.getByText('Cadastro criado')).toBeVisible()
    await expect(page.getByText(/Enviou .*CNH \(frente\)/)).toBeVisible()

    // Busca por CPF e por nome sem acento
    await page.goto('/motoristas')
    await page.getByLabel('Buscar por nome ou CPF').fill(cpf.slice(0, 6))
    await expect(page).toHaveURL(new RegExp(`q=${cpf.slice(0, 6)}`))
    await expect(visibleLink(page, name)).toBeVisible()
    await page.getByLabel('Buscar por nome ou CPF').fill(name.toLowerCase())
    await expect(visibleLink(page, name)).toBeVisible()

    // Filtro: em análise (situação padrão do cadastro)
    await page.getByRole('button', { name: 'Em análise' }).click()
    await expect(page).toHaveURL(/situacao=em_analise/)
    await expect(visibleLink(page, name)).toBeVisible()
    await page.getByRole('button', { name: 'Bloqueados' }).click()
    await expect(page.getByText('Nenhum motorista encontrado')).toBeVisible()

    expect(errors).toEqual([])
  })

  test('veículo: cadastro, foto com legenda, busca por placa e exclusão lógica', async ({ page }) => {
    const errors = trackConsoleErrors(page)
    const plate = randomPlate()
    await login(page, USERS.gerente)
    await gotoReady(page, '/veiculos/novo')

    await page.getByLabel(/^Marca/).fill('Hyundai')
    await page.getByLabel(/^Modelo/).fill('HB20')
    await page.getByLabel(/^Ano de fabricação/).fill('2024')
    await page.getByLabel(/^Ano\/modelo/).fill('2026')
    await page.getByLabel(/^Placa/).fill(plate.toLowerCase())
    await page.getByLabel(/^Cor/).fill('Branco')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText('Ano/modelo deve ser igual ao de fabricação ou o seguinte.')).toBeVisible()
    await page.getByLabel(/^Ano\/modelo/).fill('2025')
    await expect(page.getByText('Ano/modelo deve ser igual ao de fabricação ou o seguinte.')).toHaveCount(0)
    await expect(page.getByLabel(/^Placa/)).toHaveValue(plate)
    await page.getByRole('button', { name: 'Continuar' }).click()

    await expect(page.getByRole('heading', { name: 'Documentação' })).toBeVisible()
    await page.getByLabel('Veículo possui seguro').check()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText('Informe a seguradora.')).toBeVisible()
    await page.getByLabel(/^Seguradora/).fill('Seguradora Teste')
    await page.getByLabel(/^Vencimento do seguro/).fill('2027-03-15')
    await expect(page.getByText('Informe a seguradora.')).toHaveCount(0)
    await expect(page.getByText('Informe o vencimento do seguro.')).toHaveCount(0)
    await page.getByRole('button', { name: 'Continuar' }).click()

    await expect(page.getByRole('heading', { name: 'Aquisição e situação' })).toBeVisible()
    await expect(page.locator('#status option')).toHaveText(['Disponível', 'Em manutenção', 'Indisponível', 'Vendido'])
    await page.getByLabel(/^Valor de aquisição/).fill('8990000')
    await expect(page.getByLabel(/^Valor de aquisição/)).toHaveValue('89.900,00')
    await page.getByRole('button', { name: 'Cadastrar veículo' }).click()

    await expect(page).toHaveURL(/\/veiculos\/[0-9a-f-]{36}\?aba=fotos/)
    created.vehicles.push(page.url().match(/veiculos\/([0-9a-f-]{36})/)![1])

    await page.getByLabel('Legenda (opcional)').fill('Frente sem avarias')
    await page.getByLabel('Escolher arquivo').setInputFiles(PHOTO)
    await expect(page.getByText('Arquivo enviado.')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Frente sem avarias')).toBeVisible()

    await page.getByRole('tab', { name: 'Informações' }).click()
    await expect(page.getByText('R$ 89.900,00')).toBeVisible()

    // Busca por placa com hífen e minúsculas
    await page.goto('/veiculos')
    await page.getByLabel('Buscar por placa, marca ou modelo').fill(`${plate.slice(0, 3).toLowerCase()}-${plate.slice(3)}`)
    await expect(page).toHaveURL(/q=/)
    await expect(visibleLink(page, 'Hyundai HB20')).toBeVisible()

    // Exclusão lógica (gerente)
    await visibleLink(page, 'Hyundai HB20').click()
    await page.getByRole('button', { name: 'Excluir' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click()
    await expect(page).toHaveURL(/\/veiculos$/)
    await expect(page.getByText('Veículo excluído.')).toBeVisible()
    await page.getByLabel('Buscar por placa, marca ou modelo').fill(plate)
    await expect(page.getByText('Nenhum veículo encontrado')).toBeVisible()

    expect(errors).toEqual([])
  })

  test('categorias de manutenção: gerente cria, edita e desativa', async ({ page }) => {
    const name = `Revisão E2E ${randomDigits(4)}`
    await login(page, USERS.gerente)
    await page.goto('/configuracoes')
    await page.getByRole('link', { name: /Categorias de manutenção/ }).click()
    await expect(page.getByRole('heading', { name: 'Categorias de manutenção' })).toBeVisible()

    await page.getByRole('button', { name: 'Nova categoria' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel(/^Nome/).fill(name)
    await dialog.getByLabel(/A cada \(km\)/).fill('100')
    await dialog.getByRole('button', { name: 'Criar categoria' }).click()
    await expect(dialog.getByText(/Intervalo em km/)).toBeVisible()
    await dialog.getByLabel(/A cada \(km\)/).fill('15000')
    await dialog.getByLabel(/A cada \(meses\)/).fill('12')
    await dialog.getByRole('button', { name: 'Criar categoria' }).click()
    await expect(page.getByText('Categoria criada.')).toBeVisible()
    await expect(page.getByText(name, { exact: true })).toBeVisible()
    await expect(page.getByText('A cada 15.000 km ou 12 meses').first()).toBeVisible()

    const { data } = await adminClient().from('maintenance_categories').select('id').eq('name', name).single()
    created.categories.push(data!.id)

    // Nome duplicado (sem diferenciar acento/maiúscula)
    await page.getByRole('button', { name: 'Nova categoria' }).click()
    await dialog.getByLabel(/^Nome/).fill(name.toUpperCase().replace('Ã', 'A'))
    await dialog.getByRole('button', { name: 'Criar categoria' }).click()
    await expect(dialog.getByText('Já existe uma categoria com este nome.')).toBeVisible()
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: `Editar ${name}` }).click()
    await dialog.getByLabel(/^Nome/).fill(`${name} editada`)
    await dialog.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByText('Categoria atualizada.')).toBeVisible()

    await page.getByRole('switch', { name: `Desativar ${name} editada` }).click()
    await expect(page.getByText(/Categoria desativada/)).toBeVisible()
    await expect(page.getByRole('switch', { name: `Ativar ${name} editada` })).not.toBeChecked()
  })

  test('operador: cadastra e edita, mas não exclui nem altera categorias', async ({ page }) => {
    await login(page, USERS.operador)

    await page.goto(`/motoristas/${SEED_DRIVER}`)
    await expect(page.getByRole('link', { name: 'Editar' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Excluir' })).toHaveCount(0)

    await page.goto(`/veiculos/${SEED_VEHICLE}`)
    await expect(page.getByRole('link', { name: 'Editar' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Excluir' })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Fotos' }).click()
    await expect(page.getByRole('button', { name: /^Remover/ })).toHaveCount(0)

    await page.goto('/configuracoes/categorias-manutencao')
    await expect(page.getByText('Somente administradores e gerentes alteram as categorias.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Nova categoria' })).toHaveCount(0)
    await expect(page.getByRole('switch')).toHaveCount(0)
  })
})
