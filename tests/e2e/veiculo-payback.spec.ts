import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import {
  adminClient, dayBR, DEMO_PASSWORD, SUPABASE_URL, expectNoHorizontalOverflow, gotoReady, login, randomCpf, randomDigits, randomPlate, trackConsoleErrors, USERS,
} from './helpers'

/*
 * Payback do veículo (24/12/2026): aquisição − aluguel recebido, quanto falta e a previsão,
 * na aba Financeiro do veículo. Só admin/gerente enxergam.
 */

const created = { rentals: [] as string[], drivers: [] as string[], vehicles: [] as string[] }

async function createVehicle(acquisition: number | null) {
  const plate = randomPlate()
  const { data, error } = await adminClient()
    .from('vehicles')
    .insert({
      brand: 'Teste', model: `Payback ${plate}`, manufacture_year: 2024, model_year: 2024, color: 'Prata', plate, odometer_km: 10_000,
      acquisition_value: acquisition, acquisition_date: acquisition ? dayBR(-60) : null,
    })
    .select('id')
    .single()
  if (error) throw error
  created.vehicles.push(data.id)
  return data.id
}

async function userClient(email: string) {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!key) throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ausente.')
  const client = createClient(SUPABASE_URL, key, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error } = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD })
  if (error) throw error
  return client
}

test.afterAll(async () => {
  const admin = adminClient()
  if (created.rentals.length) {
    const { data } = await admin.from('receivables').select('id').in('rental_id', created.rentals)
    const ids = (data ?? []).map((r) => r.id)
    if (ids.length) await admin.from('payments').delete().in('receivable_id', ids)
    for (const table of ['receivables', 'rental_events', 'rental_vehicles'] as const) {
      await admin.from(table).delete().in('rental_id', created.rentals)
    }
    await admin.from('rentals').delete().in('id', created.rentals)
  }
  if (created.vehicles.length) await admin.from('vehicles').delete().in('id', created.vehicles)
  if (created.drivers.length) await admin.from('drivers').delete().in('id', created.drivers)
})

test.describe('payback do veículo', () => {
  test('mostra quanto falta e a previsão', async ({ page }) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    const admin = adminClient()
    const vehicleId = await createVehicle(10_000)
    const { data: driver, error: driverError } = await admin
      .from('drivers')
      .insert({
        full_name: `Payback E2E ${randomDigits(5)}`, cpf: randomCpf(), birth_date: '1990-01-01', mobile_phone: `+55119${randomDigits(8)}`,
        cnh_number: `9${randomDigits(10)}`, cnh_category: 'B', cnh_expiry_date: dayBR(400), status: 'ativo',
      })
      .select('id')
      .single()
    if (driverError) throw driverError
    created.drivers.push(driver.id)
    const { data: rental, error } = await admin
      .from('rentals')
      .insert({
        driver_id: driver.id, vehicle_id: vehicleId, start_date: dayBR(-7), expected_end_date: dayBR(49), billing_period: 'semanal',
        rent_amount: 1000, first_due_date: dayBR(0), payment_method: 'pix',
      })
      .select('id')
      .single()
    if (error) throw error
    created.rentals.push(rental.id)

    const gerente = await userClient(USERS.gerente)
    expect((await gerente.rpc('rental_activate', { p_id: rental.id, p_odometer_start: 10_000 })).error).toBeNull()
    const { data: first } = await admin.from('receivables').select('id').eq('rental_id', rental.id).eq('installment_number', 1).single()
    expect((await gerente.rpc('receivable_pay', { p_receivable: first!.id, p_paid_on: dayBR(0), p_amount: 1000, p_method: 'pix' })).error).toBeNull()
    const { data: payback } = await gerente.rpc('vehicle_payback', { p_vehicle: vehicleId })
    const p = payback as { forecast_date: string; method: string }
    expect(p.method).toBe('parcelas_e_aluguel')

    await login(page, USERS.gerente)
    await gotoReady(page, `/veiculos/${vehicleId}?aba=financeiro`)
    await expect(page.getByText('Payback do veículo')).toBeVisible()
    await expect(page.getByRole('progressbar', { name: 'Investimento recuperado' })).toHaveAttribute('aria-valuenow', '10')
    await expect(page.getByText(/1\.000,00 recebidos de R\$\s10\.000,00/)).toBeVisible()
    const remaining = page.getByText('Falta para o payback').locator('..')
    await expect(remaining).toContainText(/9\.000,00/)
    const [y, m, d] = p.forecast_date.split('-')
    await expect(page.getByText('Previsão do payback').locator('..')).toContainText(`${d}/${m}/${y}`)
    await expect(page.getByTestId('payback-method')).toContainText('Parcelas em aberto')
    await expectNoHorizontalOverflow(page)

    // Sem valor de aquisição: convite para preencher o cadastro.
    const bare = await createVehicle(null)
    await gotoReady(page, `/veiculos/${bare}?aba=financeiro`)
    await expect(page.getByRole('link', { name: 'cadastro do veículo' })).toHaveAttribute('href', `/veiculos/${bare}/editar`)
    expect(errors).toEqual([])
  })

  test('operador não vê o payback', async ({ page }) => {
    const vehicleId = await createVehicle(5_000)
    await login(page, USERS.operador)
    await gotoReady(page, `/veiculos/${vehicleId}?aba=financeiro`)
    await expect(page.getByText('Payback do veículo')).toHaveCount(0)
  })
})
