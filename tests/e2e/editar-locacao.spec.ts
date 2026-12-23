import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import {
  adminClient, dayBR, DEMO_PASSWORD, SUPABASE_URL, expectNoHorizontalOverflow, gotoReady, login, randomCpf, randomDigits, randomPlate,
  trackConsoleErrors, USERS,
} from './helpers'

/* Edição de locação em andamento (23/12/2026): todos os campos, com motivo; parcelas pagas mantidas. */

const created = { rentals: [] as string[], drivers: [] as string[], vehicles: [] as string[] }

async function userClient(email: string) {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!key) throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ausente.')
  const client = createClient(SUPABASE_URL, key, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error } = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD })
  if (error) throw error
  return client
}

/** Locação semanal de 8 semanas (começou há 14 dias), ativa, com a 1ª parcela paga. */
async function activeRental() {
  const admin = adminClient()
  const { data: driver, error: e1 } = await admin.from('drivers').insert({
    full_name: `Edição E2E ${randomDigits(5)}`, cpf: randomCpf(), birth_date: '1990-01-01', mobile_phone: `+55119${randomDigits(8)}`,
    cnh_number: `9${randomDigits(10)}`, cnh_category: 'B', cnh_expiry_date: dayBR(400), status: 'ativo',
  }).select('id').single()
  if (e1) throw e1
  created.drivers.push(driver.id)
  const plate = randomPlate()
  const { data: vehicle, error: e2 } = await admin.from('vehicles').insert({
    brand: 'Teste', model: `Edição ${plate}`, manufacture_year: 2024, model_year: 2024, color: 'Prata', plate, odometer_km: 20_000,
  }).select('id').single()
  if (e2) throw e2
  created.vehicles.push(vehicle.id)
  const { data: rental, error: e3 } = await admin.from('rentals').insert({
    driver_id: driver.id, vehicle_id: vehicle.id, start_date: dayBR(-14), expected_end_date: dayBR(41), billing_period: 'semanal',
    rent_amount: 777, first_due_date: dayBR(-7), payment_method: 'pix',
  }).select('id').single()
  if (e3) throw e3
  created.rentals.push(rental.id)
  const gerente = await userClient(USERS.gerente)
  const { error: e4 } = await gerente.rpc('rental_activate', { p_id: rental.id, p_odometer_start: 20_000 })
  if (e4) throw e4
  const { data: first } = await admin.from('receivables').select('id').eq('rental_id', rental.id).eq('installment_number', 1).single()
  const { error: e5 } = await gerente.rpc('receivable_pay', { p_receivable: first!.id, p_paid_on: dayBR(0), p_amount: 777, p_method: 'pix' })
  if (e5) throw e5
  return rental.id
}

test.afterAll(async () => {
  const admin = adminClient()
  if (created.rentals.length) {
    const { data } = await admin.from('receivables').select('id').in('rental_id', created.rentals)
    const ids = (data ?? []).map((r) => r.id)
    if (ids.length) await admin.from('payments').delete().in('receivable_id', ids)
    for (const table of ['receivables', 'rental_events', 'rental_vehicles', 'contracts'] as const) {
      await admin.from(table).delete().in('rental_id', created.rentals)
    }
    await admin.from('rentals').delete().in('id', created.rentals)
  }
  if (created.vehicles.length) await admin.from('vehicles').delete().in('id', created.vehicles)
  if (created.drivers.length) await admin.from('drivers').delete().in('id', created.drivers)
})

test.describe('edição de locação em andamento', () => {
  test('gerente edita valor, término, multa e juros; parcela paga não muda', async ({ page }) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    const rentalId = await activeRental()

    await login(page, USERS.gerente)
    await gotoReady(page, `/locacoes/${rentalId}`)
    await page.getByRole('link', { name: 'Editar' }).click()
    await expect(page).toHaveURL(new RegExp(`/locacoes/${rentalId}/editar$`))
    await expect(page.getByRole('note')).toContainText('já está em andamento')

    await page.getByRole('button', { name: /^2\./ }).click()
    await page.getByLabel(/^Aluguel semanal/).fill('120000')
    await page.getByLabel(/^Término previsto/).fill(dayBR(55))
    const effect = page.getByRole('region', { name: 'Efeito da edição' })
    await expect(effect).toContainText('aluguel R$ 777,00 → R$ 1.200,00')
    await expect(effect).toContainText('1 com pagamento mantida(s)')
    await expect(effect).toContainText(/\d+ nova\(s\)/)
    await expectNoHorizontalOverflow(page)

    await page.getByRole('button', { name: /^3\./ }).click()
    await page.getByLabel(/^Multa por atraso/).fill('2,00')
    await page.getByLabel(/^Juros de mora/).fill('1,00')
    await page.getByRole('button', { name: 'Salvar alterações' }).click()
    await expect(page.getByText('Informe o motivo da alteração.')).toBeVisible()
    await page.getByLabel(/^Motivo da alteração/).fill('Valor renegociado com o motorista')
    await page.getByRole('button', { name: 'Salvar alterações' }).click()

    await expect(page).toHaveURL(new RegExp(`/locacoes/${rentalId}$`))
    await expect(page.getByText(/Locação atualizada\./).first()).toBeVisible()

    const admin = adminClient()
    const { data: rows } = await admin.from('receivables').select('installment_number, principal_amount, status')
      .eq('rental_id', rentalId).neq('status', 'cancelado').order('installment_number')
    expect(rows!.length).toBeGreaterThanOrEqual(9)
    expect(rows![0]).toMatchObject({ installment_number: 1, principal_amount: 777, status: 'pago' })
    // Semanas cheias a R$ 1.200,00 (a última pode ser proporcional ao novo término).
    expect(rows!.slice(1, -1).every((r) => Number(r.principal_amount) === 1200 && r.status === 'em_aberto')).toBe(true)
    const { data: rental } = await admin.from('rentals').select('rent_amount, expected_end_date, late_fine_percent, late_interest_percent').eq('id', rentalId).single()
    expect(rental).toMatchObject({ rent_amount: 1200, expected_end_date: dayBR(55), late_fine_percent: 2, late_interest_percent: 1 })
    const { data: events } = await admin.from('rental_events').select('description').eq('rental_id', rentalId).eq('kind', 'editada')
    expect(events?.[0]?.description).toContain('Motivo: Valor renegociado com o motorista')

    expect(errors).toEqual([])
  })

  test('operador não edita locação em andamento', async ({ page }) => {
    const rentalId = await activeRental()
    await login(page, USERS.operador)
    await gotoReady(page, `/locacoes/${rentalId}`)
    await expect(page.getByRole('link', { name: 'Editar' })).toHaveCount(0)
    await page.goto(`/locacoes/${rentalId}/editar`)
    await expect(page).toHaveURL(/\/sem-permissao/)
  })
})
