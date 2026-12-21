import { expect, test, type Page } from '@playwright/test'
import { adminClient, dayBR, gotoReady, monthAfterBR, login, randomCpf, randomDigits, randomPlate, trackConsoleErrors, USERS } from './helpers'

const created = { rentals: [] as string[], drivers: [] as string[], vehicles: [] as string[] }

async function createDriver(name: string) {
  const { data, error } = await adminClient()
    .from('drivers')
    .insert({
      full_name: name, cpf: randomCpf(), birth_date: '1990-01-01', mobile_phone: `+55119${randomDigits(8)}`,
      cnh_number: `9${randomDigits(10)}`, cnh_category: 'B', cnh_expiry_date: dayBR(400), status: 'ativo',
    })
    .select('id')
    .single()
  if (error) throw error
  created.drivers.push(data.id)
  return data.id
}

async function createVehicle(odometer: number) {
  const plate = randomPlate()
  const { data, error } = await adminClient()
    .from('vehicles')
    .insert({ brand: 'Teste', model: `E2E ${plate}`, manufacture_year: 2024, model_year: 2024, color: 'Prata', plate, odometer_km: odometer })
    .select('id, plate')
    .single()
  if (error) throw error
  created.vehicles.push(data.id)
  return data
}

const rentalIdFromUrl = (page: Page) => new URL(page.url()).pathname.split('/').pop() as string

async function openMore(page: Page) {
  await page.getByRole('button', { name: /Mais ações/ }).click()
}

test.afterAll(async () => {
  const admin = adminClient()
  if (created.rentals.length) {
    for (const table of ['receivables', 'rental_events', 'rental_vehicles'] as const) {
      await admin.from(table).delete().in('rental_id', created.rentals)
    }
    await admin.from('rentals').delete().in('id', created.rentals)
  }
  if (created.vehicles.length) await admin.from('vehicles').delete().in('id', created.vehicles)
  if (created.drivers.length) await admin.from('drivers').delete().in('id', created.drivers)
})

test.describe('locações', () => {
  test('ciclo completo: cadastro com prévia, ativação, parcelas, troca de veículo e encerramento com km excedente', async ({ page }) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    const name = `Locatário E2E ${randomDigits(5)}`
    const driverId = await createDriver(name)
    const v1 = await createVehicle(10_000)
    const v2 = await createVehicle(20_000)

    await login(page, USERS.admin)
    await gotoReady(page, `/locacoes/nova?motorista=${driverId}&veiculo=${v1.id}`)

    // Etapa 1: motorista e veículo vêm preenchidos pelo link
    await expect(page.getByLabel(/^Motorista/)).toHaveValue(driverId)
    await expect(page.getByLabel(/^Veículo/)).toHaveValue(v1.id)
    await page.getByRole('button', { name: 'Continuar' }).click()

    // Etapa 2: período, valores e prévia das parcelas
    await expect(page.getByRole('heading', { name: 'Período e valores' })).toBeVisible()
    await page.getByLabel(/^Início/).fill(dayBR(-14))
    await page.getByLabel(/^Término previsto/).fill(dayBR(60))
    await page.getByLabel(/^Aluguel semanal/).fill('70000')
    await expect(page.getByLabel(/^Aluguel semanal/)).toHaveValue('700,00')
    await page.getByLabel(/^Primeiro vencimento/).fill(dayBR(-7))
    const preview = page.getByRole('region', { name: 'Prévia das parcelas' })
    await expect(preview.getByText('11 parcelas')).toBeVisible()
    // Pagamento após o uso: vencimento depois do fim do primeiro período é recusado antes de avançar
    await page.getByLabel(/^Primeiro vencimento/).fill(dayBR(-5))
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText(/O primeiro vencimento deve ficar entre/).first()).toBeVisible()
    await page.getByLabel(/^Primeiro vencimento/).fill(dayBR(-7))
    await page.getByRole('button', { name: 'Continuar' }).click()

    // Etapa 3: franquia de km
    await expect(page.getByRole('heading', { name: 'Condições' })).toBeVisible()
    await page.getByLabel(/^Franquia de km/).fill('1000')
    await page.getByLabel(/^Valor por km excedente/).fill('050')
    await page.getByRole('button', { name: 'Cadastrar locação' }).click()

    await expect(page).toHaveURL(/\/locacoes\/[0-9a-f-]{36}$/)
    const rentalId = rentalIdFromUrl(page)
    created.rentals.push(rentalId)
    await expect(page.getByText('Pré-cadastro').first()).toBeVisible()

    // Veículo aparece como reservado enquanto a locação não começa
    await gotoReady(page, `/veiculos/${v1.id}`)
    await expect(page.getByText('Reservado em locação')).toBeVisible()
    await gotoReady(page, `/locacoes/${rentalId}`)

    // Ativação: km menor que a do veículo é recusada
    await page.getByRole('button', { name: 'Ativar' }).click()
    const activate = page.getByRole('dialog', { name: 'Ativar locação' })
    await activate.getByLabel(/Km na entrega/).fill('9000')
    await activate.getByRole('button', { name: 'Ativar e gerar parcelas' }).click()
    await expect(page.getByText(/não pode ser menor/i).first()).toBeVisible()
    await activate.getByLabel(/Km na entrega/).fill('10000')
    await activate.getByRole('button', { name: 'Ativar e gerar parcelas' }).click()
    await expect(page.getByText(/Locação ativada\. 11 parcela/)).toBeVisible()
    await expect(page.getByText('Ativa', { exact: true }).first()).toBeVisible()

    // Parcelas: as já vencidas aparecem como vencidas
    await page.getByRole('tab', { name: 'Cobranças' }).click()
    await expect(page.getByText('Vencido', { exact: true }).first()).toBeVisible()
    await expect(page.getByText(/^Vence /)).toHaveCount(11)

    // Troca de veículo
    await openMore(page)
    await page.getByRole('menuitem', { name: 'Trocar veículo' }).click()
    const change = page.getByRole('dialog', { name: 'Trocar veículo' })
    await change.getByLabel(/^Novo veículo/).selectOption(v2.id)
    await change.getByLabel(/^Data da troca/).fill(dayBR(-7))
    await change.getByLabel(/^Km do veículo devolvido/).fill('10500')
    await change.getByLabel(/^Km do novo veículo/).fill('20000')
    await change.getByRole('button', { name: 'Confirmar troca' }).click()
    await expect(page.getByText('Veículo trocado.')).toBeVisible()
    await page.getByRole('tab', { name: 'Veículos' }).click()
    await expect(page.getByText('Em uso')).toBeVisible()
    await expect(page.getByText(/500 km rodados/)).toBeVisible()

    // Encerramento com prévia do km excedente
    await page.getByRole('button', { name: 'Encerrar', exact: true }).click()
    const close = page.getByRole('dialog', { name: 'Encerrar locação' })
    await close.getByLabel(/^Km na devolução/).fill('22500')
    await close.getByLabel(/^Situação do veículo devolvido/).selectOption('em_manutencao')
    await expect(close.getByText(/Km excedente:/)).toBeVisible()
    await expect(close.getByText(/parcela\(s\) futura\(s\) cancelada\(s\)/)).toBeVisible()
    await close.getByRole('button', { name: 'Encerrar locação' }).click()
    await expect(page.getByText('Locação encerrada.')).toBeVisible()
    await expect(page.getByText('Encerrada', { exact: true }).first()).toBeVisible()

    const admin = adminClient()
    const { data: rec } = await admin.from('receivables').select('kind, status, original_amount').eq('rental_id', rentalId)
    const excess = (rec ?? []).filter((r) => r.kind === 'km_excedente')
    expect(excess).toHaveLength(1)
    expect(Number(excess[0].original_amount)).toBeGreaterThan(0)
    expect((rec ?? []).some((r) => r.status === 'cancelado')).toBe(true)
    const { data: vehicles } = await admin.from('vehicles').select('id, status, odometer_km').in('id', [v1.id, v2.id])
    expect(vehicles?.find((v) => v.id === v1.id)?.status).toBe('disponivel')
    expect(vehicles?.find((v) => v.id === v2.id)).toMatchObject({ status: 'em_manutencao', odometer_km: 22500 })

    // Listagem: busca pelo motorista e filtro de encerradas; aba do motorista
    await gotoReady(page, `/locacoes?situacao=encerrada&q=${encodeURIComponent(name)}`)
    await expect(page.getByText('1 locação encontrada')).toBeVisible()
    await gotoReady(page, `/motoristas/${driverId}?aba=locacoes`)
    await expect(page.getByRole('link', { name: /Nova locação/ })).toBeVisible()
    await expect(page.locator(`a[href="/locacoes/${rentalId}"]`).filter({ visible: true })).toHaveCount(1)

    expect(errors).toEqual([])
  })

  test('operador ativa e suspende, mas não renova nem faz aditamento', async ({ page }) => {
    const driverId = await createDriver(`Operador E2E ${randomDigits(5)}`)
    const v = await createVehicle(5_000)
    const { data: rental, error } = await adminClient()
      .from('rentals')
      .insert({
        driver_id: driverId, vehicle_id: v.id, start_date: dayBR(0), expected_end_date: dayBR(90), billing_period: 'mensal',
        rent_amount: 2800, first_due_date: monthAfterBR(dayBR(0)),
      })
      .select('id')
      .single()
    if (error) throw error
    created.rentals.push(rental.id)

    await login(page, USERS.operador)
    await gotoReady(page, `/locacoes/${rental.id}`)
    await page.getByRole('button', { name: 'Ativar' }).click()
    const activate = page.getByRole('dialog', { name: 'Ativar locação' })
    await activate.getByLabel(/Km na entrega/).fill('5000')
    await activate.getByRole('button', { name: 'Ativar e gerar parcelas' }).click()
    await expect(page.getByText(/Locação ativada\. [34] parcela/)).toBeVisible()

    await openMore(page)
    await expect(page.getByRole('menuitem', { name: 'Trocar veículo' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Renovar' })).toHaveCount(0)
    await expect(page.getByRole('menuitem', { name: 'Aditamento' })).toHaveCount(0)
    await page.getByRole('menuitem', { name: 'Suspender' }).click()
    const suspend = page.getByRole('dialog', { name: 'Suspender locação' })
    await suspend.getByLabel(/^Motivo/).fill('Atraso no pagamento')
    await suspend.getByRole('button', { name: 'Suspender' }).click()
    await expect(page.getByText('Locação suspensa.')).toBeVisible()
    await expect(page.getByText('Suspensa', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Atraso no pagamento')).toBeVisible()
  })
})
