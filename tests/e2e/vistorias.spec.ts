import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { adminClient, dayBR, gotoReady, login, randomCpf, randomDigits, randomPlate, trackConsoleErrors, USERS } from './helpers'

const FOTO = join(__dirname, 'fixtures', 'foto-teste.jpg')
const REQUIRED = ['Frente', 'Lateral direita', 'Traseira', 'Lateral esquerda', 'Para-brisa', 'Pneus', 'Interior', 'Painel']
const created = { rentals: [] as string[], drivers: [] as string[], vehicles: [] as string[] }

test.afterAll(async () => {
  const admin = adminClient()
  if (created.rentals.length) {
    // Vistorias são imutáveis pela aplicação; a limpeza do teste usa a chave de serviço.
    const { data: inspections } = await admin.from('inspections').select('id').in('rental_id', created.rentals)
    const ids = (inspections ?? []).map((i) => i.id)
    if (ids.length) {
      const { data: photos } = await admin.from('inspection_photos').select('storage_path, thumb_path').in('inspection_id', ids)
      await admin.from('inspections').update({ status: 'rascunho', finished_at: null, finished_by: null }).in('id', ids)
      await admin.from('inspection_photos').delete().in('inspection_id', ids)
      await admin.from('inspections').delete().in('id', ids)
      const paths = (photos ?? []).flatMap((p) => [p.storage_path, p.thumb_path].filter(Boolean) as string[])
      if (paths.length) await admin.storage.from('inspections').remove(paths)
    }
    const { data: contracts } = await admin.from('contracts').select('id').in('rental_id', created.rentals)
    if (contracts?.length) await admin.from('contracts').delete().in('id', contracts.map((c) => c.id))
    for (const table of ['receivables', 'rental_events', 'rental_vehicles'] as const) {
      await admin.from(table).delete().in('rental_id', created.rentals)
    }
    await admin.from('rentals').delete().in('id', created.rentals)
  }
  if (created.vehicles.length) await admin.from('vehicles').delete().in('id', created.vehicles)
  if (created.drivers.length) await admin.from('drivers').delete().in('id', created.drivers)
})

async function createRental() {
  const admin = adminClient()
  const phone = `+55119${randomDigits(8)}`
  const { data: driver, error: e1 } = await admin.from('drivers').insert({
    full_name: `Motorista Vistoria ${randomDigits(5)}`, cpf: randomCpf(), birth_date: '1990-01-01', mobile_phone: phone,
    cnh_number: `9${randomDigits(10)}`, cnh_category: 'B', cnh_expiry_date: dayBR(400), status: 'ativo',
  }).select('id').single()
  if (e1) throw e1
  created.drivers.push(driver.id)
  const plate = randomPlate()
  const { data: vehicle, error: e2 } = await admin.from('vehicles').insert({
    brand: 'Teste', model: `Vistoria ${plate}`, manufacture_year: 2024, model_year: 2025, color: 'Prata', plate, odometer_km: 5000,
  }).select('id').single()
  if (e2) throw e2
  created.vehicles.push(vehicle.id)
  const { data: rental, error: e3 } = await admin.from('rentals').insert({
    driver_id: driver.id, vehicle_id: vehicle.id, start_date: dayBR(0), expected_end_date: dayBR(27), first_due_date: dayBR(0),
    billing_period: 'semanal', rent_amount: 600,
  }).select('id').single()
  if (e3) throw e3
  created.rentals.push(rental.id)
  return rental.id
}

async function uploadRequiredPhotos(page: Page) {
  for (const label of REQUIRED) {
    await page.getByLabel(`Escolher fotos: ${label}`, { exact: true }).setInputFiles(FOTO)
    await expect(page.getByRole('button', { name: new RegExp(`^Ampliar ${label}`) })).toBeVisible({ timeout: 20_000 })
  }
}

test.describe('vistorias', () => {
  test('entrega guiada com fotos, ativação, devolução com avaria e comparação', async ({ page }) => {
    test.setTimeout(240_000)
    const errors = trackConsoleErrors(page)
    const rentalId = await createRental()
    await login(page, USERS.operador)

    // --- Entrega ---
    await gotoReady(page, `/locacoes/${rentalId}?aba=vistorias`)
    await expect(page.getByText('Nenhuma vistoria')).toBeVisible()
    await page.getByRole('button', { name: 'Vistoria de entrega' }).click()
    await expect(page).toHaveURL(/\/vistorias\/[0-9a-f-]{36}$/)
    const deliveryUrl = page.url()
    await expect(page.getByText('Em andamento').first()).toBeVisible()
    await expect(page.getByLabel('Quilometragem (km)')).toHaveValue('5000')
    await expect(page.getByRole('button', { name: 'Concluir vistoria' })).toBeDisabled()

    await uploadRequiredPhotos(page)
    await page.getByLabel('Nível de combustível').selectOption({ label: 'Cheio' })
    await page.getByRole('button', { name: 'Ótimo', exact: true }).click()
    await page.getByRole('button', { name: 'Marcar os demais como OK' }).click()
    await page.getByRole('button', { name: 'Estepe', exact: true }).click()
    await page.getByRole('button', { name: 'Macaco', exact: true }).click()
    await expect(page.getByText('Tudo pronto para concluir.')).toBeVisible()
    await page.getByRole('button', { name: 'Concluir vistoria' }).click()
    await expect(page.getByText(/Vistoria concluída/).first()).toBeVisible()
    await expect(page.getByText('Concluída', { exact: true }).first()).toBeVisible()
    // Concluída: sem edição e o operador não cancela
    await expect(page.getByRole('button', { name: 'Concluir vistoria' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Cancelar vistoria' })).toHaveCount(0)

    // PDF gerado sob demanda, privado
    const pdf = await page.request.get(`${new URL(deliveryUrl).pathname}/pdf`)
    expect(pdf.status()).toBe(200)
    expect(pdf.headers()['content-type']).toBe('application/pdf')
    expect(pdf.headers()['cache-control']).toContain('no-store')
    expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-')

    // --- Ativação usa a km da vistoria ---
    await gotoReady(page, `/locacoes/${rentalId}`)
    await page.getByRole('button', { name: 'Ativar' }).click()
    const activate = page.getByRole('dialog', { name: 'Ativar locação' })
    await expect(activate.getByText(/Vistoria de entrega concluída com 5\.000 km/)).toBeVisible()
    await activate.getByRole('button', { name: 'Ativar e gerar parcelas' }).click()
    await expect(page.getByText(/Locação ativada/)).toBeVisible()

    // --- Devolução ---
    await gotoReady(page, `/locacoes/${rentalId}?aba=vistorias`)
    await page.getByRole('button', { name: 'Vistoria de devolução' }).click()
    await expect(page).toHaveURL(/\/vistorias\/[0-9a-f-]{36}$/)
    await uploadRequiredPhotos(page)
    await page.getByLabel('Quilometragem (km)').fill('5840')
    await page.getByLabel('Nível de combustível').selectOption({ label: 'Reserva' })
    await page.getByRole('button', { name: 'Regular', exact: true }).click()
    await page.getByRole('group', { name: 'Lataria' }).getByRole('button', { name: 'Avaria' }).click()
    await page.getByLabel('Descrição da avaria: Lataria').fill('Amassado na porta traseira direita')
    await page.getByRole('button', { name: 'Marcar os demais como OK' }).click()
    await page.getByRole('button', { name: 'Estepe', exact: true }).click()
    // Avaria sem foto de detalhe bloqueia a conclusão
    await expect(page.getByRole('button', { name: 'Concluir vistoria' })).toBeDisabled()
    await page.getByLabel('Descrição da avaria', { exact: true }).fill('Amassado na porta')
    await page.getByLabel('Escolher fotos: Detalhes de avarias', { exact: true }).setInputFiles(FOTO)
    await expect(page.getByRole('button', { name: /^Ampliar Detalhes de avarias: Amassado na porta/ })).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Concluir vistoria' }).click()
    await expect(page.getByText(/Vistoria concluída/).first()).toBeVisible()

    // --- Comparação ---
    await page.getByRole('link', { name: 'Comparar entrega × devolução' }).click()
    await expect(page).toHaveURL(/\/vistorias\/comparar\?/)
    await expect(page.getByText('840 km', { exact: true })).toBeVisible()
    await expect(page.getByText(/Há diferenças que podem gerar cobrança/)).toBeVisible()
    await expect(page.getByText('Avaria nova', { exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Não devolvido', exact: true })).toBeVisible() // macaco
    await expect(page.getByRole('img', { name: /Frente na devolução/ })).toBeVisible()

    // Histórico da locação registra as vistorias
    await gotoReady(page, `/locacoes/${rentalId}?aba=historico`)
    await expect(page.getByText(/Vistoria de entrega VIS-\d{6} concluída/)).toBeVisible()
    await expect(page.getByText(/Vistoria de devolução VIS-\d{6} concluída/)).toBeVisible()
    expect(errors).toEqual([])
  })

  test('gerente cancela vistoria concluída com motivo e uma nova pode ser feita', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'fluxo administrativo: somente desktop')
    test.setTimeout(120_000)
    const rentalId = await createRental()
    await login(page, USERS.gerente)
    await gotoReady(page, `/locacoes/${rentalId}?aba=vistorias`)
    await page.getByRole('button', { name: 'Vistoria de entrega' }).click()
    await expect(page).toHaveURL(/\/vistorias\/[0-9a-f-]{36}$/)
    await uploadRequiredPhotos(page)
    await page.getByLabel('Nível de combustível').selectOption({ label: 'Cheio' })
    await page.getByRole('button', { name: 'Bom', exact: true }).click()
    await page.getByRole('button', { name: 'Marcar os demais como OK' }).click()
    await page.getByRole('button', { name: 'Concluir vistoria' }).click()
    await expect(page.getByText(/Vistoria concluída/).first()).toBeVisible()

    await page.getByRole('button', { name: 'Cancelar vistoria' }).click()
    const dialog = page.getByRole('dialog', { name: 'Cancelar vistoria' })
    await dialog.getByLabel(/Motivo/).fill('Fotos do veículo errado')
    await dialog.getByRole('button', { name: 'Cancelar vistoria' }).click()
    await expect(page.getByText('Vistoria cancelada.')).toBeVisible()
    await expect(page.getByText('Cancelada', { exact: true }).first()).toBeVisible()

    await gotoReady(page, `/locacoes/${rentalId}?aba=vistorias`)
    await expect(page.getByRole('button', { name: 'Vistoria de entrega' })).toBeVisible()
    await gotoReady(page, '/vistorias?situacao=canceladas')
    await expect(page.getByText(/VIS-\d{6}/).first()).toBeVisible()
  })
})
