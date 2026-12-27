import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import {
  adminClient, dayBR, DEMO_TENANT, DEMO_PASSWORD, SUPABASE_URL, expectNoHorizontalOverflow, gotoReady, login, randomCpf, randomDigits, randomPlate, trackConsoleErrors, USERS,
  waitForEmail,
} from './helpers'

/*
 * Ajustes de 21/12/2026 (2ª rodada): e-mail de acesso com a marca do locador, pagamento
 * após o uso, contas a receber em ordem de vencimento e fluxo previsto × realizado do veículo.
 */

const created = { rentals: [] as string[], drivers: [] as string[], vehicles: [] as string[], users: [] as string[] }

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

async function createVehicle() {
  const plate = randomPlate()
  const { data, error } = await adminClient()
    .from('vehicles')
    .insert({ brand: 'Teste', model: `Fluxo ${plate}`, manufacture_year: 2024, model_year: 2024, color: 'Prata', plate, odometer_km: 20_000 })
    .select('id, plate')
    .single()
  if (error) throw error
  created.vehicles.push(data.id)
  return data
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
  if (created.vehicles.length) {
    await admin.from('expenses').delete().in('vehicle_id', created.vehicles)
    await admin.from('vehicles').delete().in('id', created.vehicles)
  }
  if (created.drivers.length) await admin.from('drivers').delete().in('id', created.drivers)
  for (const id of created.users) await admin.auth.admin.deleteUser(id)
})

test.describe('ajustes 2', () => {
  test('convite: e-mail com a logomarca e o nome do locador', async ({ page, request }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'um envio de e-mail basta')
    const admin = adminClient()
    const { data: company } = await admin.from('company_settings').select('trade_name, legal_name').eq('tenant_id', DEMO_TENANT).single()
    const companyName = company?.trade_name || company?.legal_name || ''
    expect(companyName).not.toBe('')

    // A imagem do e-mail é pública (o leitor de e-mail não tem sessão).
    const logo = await request.get('/marca/logo')
    expect(logo.status()).toBe(200)
    expect(logo.headers()['content-type']).toMatch(/^image\//)

    const email = `convite.${randomDigits(6)}@teste.local`
    const since = new Date(Date.now() - 5_000)
    await login(page, USERS.admin)
    await gotoReady(page, '/configuracoes/usuarios')
    await page.getByRole('button', { name: 'Novo usuário' }).click()
    const dialog = page.getByRole('dialog', { name: 'Novo usuário' })
    await dialog.getByLabel(/^Nome completo/).fill('Convite E2E (DEMO)')
    await dialog.getByLabel(/^E-mail/).fill(email)
    await dialog.getByRole('button', { name: 'Enviar convite' }).click()
    await expect(page.getByText(`Convite enviado para ${email}.`)).toBeVisible()
    const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
    const user = users.users.find((u) => u.email === email)
    expect(user?.user_metadata?.company_name).toBe(companyName)
    if (user) created.users.push(user.id)

    const html = await waitForEmail(email, 'Seu acesso ao Rodatrampo', since)
    expect(html).toContain('/marca/logo')
    expect(html).toContain(companyName)
    expect(html).toMatch(/href="[^"]*\/auth\/confirm\?token_hash=/)
  })

  test('nova locação: primeiro vencimento padrão no fim do primeiro período', async ({ page }) => {
    await login(page, USERS.gerente)
    await gotoReady(page, '/locacoes/nova')
    // Motoristas com locação em aberto aparecem desabilitados: escolhe o primeiro disponível.
    const driver = await page.getByLabel(/^Motorista/).locator('option:not([disabled]):not([value=""])').first().getAttribute('value')
    await page.getByLabel(/^Motorista/).selectOption(driver!)
    const vehicle = await page.getByLabel(/^Veículo/).locator('option:not([disabled]):not([value=""])').first().getAttribute('value')
    await page.getByLabel(/^Veículo/).selectOption(vehicle!)
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByRole('heading', { name: 'Período e valores' })).toBeVisible()
    await expect(page.getByLabel(/^Início/)).toHaveValue(dayBR(0))
    await expect(page.getByLabel(/^Primeiro vencimento/)).toHaveValue(dayBR(7))
    // Vencer no próprio dia do início (pagamento antecipado) não é aceito.
    await page.getByLabel(/^Primeiro vencimento/).fill(dayBR(0))
    await page.getByLabel(/^Aluguel semanal/).fill('50000')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText(/O primeiro vencimento deve ficar entre .* \(pagamento após o uso\)/).first()).toBeVisible()
  })

  test('ativação: 1ª parcela vence 7 dias depois; a receber em ordem de vencimento; fluxo do veículo', async ({ page }) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    const driverId = await createDriver(`Fluxo E2E ${randomDigits(5)}`)
    const vehicle = await createVehicle()
    const admin = adminClient()
    const { data: rental, error } = await admin
      .from('rentals')
      .insert({
        driver_id: driverId, vehicle_id: vehicle.id, start_date: dayBR(-14), expected_end_date: dayBR(41), billing_period: 'semanal',
        rent_amount: 777, first_due_date: dayBR(-7), payment_method: 'pix',
      })
      .select('id')
      .single()
    if (error) throw error
    created.rentals.push(rental.id)

    await login(page, USERS.gerente)
    await gotoReady(page, `/locacoes/${rental.id}`)
    await page.getByRole('button', { name: 'Ativar' }).click()
    const activate = page.getByRole('dialog', { name: 'Ativar locação' })
    await activate.getByLabel(/Km na entrega/).fill('20000')
    await activate.getByRole('button', { name: 'Ativar e gerar parcelas' }).click()
    await expect(page.getByText(/Locação ativada\. 8 parcela/)).toBeVisible()
    const { data: dues } = await admin.from('receivables').select('due_date, period_end').eq('rental_id', rental.id).order('installment_number')
    expect(dues?.[0]?.due_date).toBe(dayBR(-7))
    expect(dues?.every((r) => r.due_date > r.period_end)).toBe(true)

    // Contas a receber: sem filtro e com filtro, do vencimento mais antigo para o mais novo.
    for (const url of ['/financeiro/receber', '/financeiro/receber?situacao=abertas', `/financeiro/receber?q=${vehicle.plate}`]) {
      await gotoReady(page, url)
      const texts = await page.getByText(/^Vence \d{2}\/\d{2}\/\d{4}/).allTextContents()
      const isoDates = texts.map((t) => t.match(/(\d{2})\/(\d{2})\/(\d{4})/)!).map((m) => `${m[3]}-${m[2]}-${m[1]}`)
      expect(isoDates.length).toBeGreaterThan(1)
      expect(isoDates).toEqual([...isoDates].sort())
    }

    // Fluxo do veículo: recebimento de hoje, despesa prevista para daqui a 3 dias.
    const { data: first } = await admin.from('receivables').select('id').eq('rental_id', rental.id).eq('installment_number', 1).single()
    const gerente = await userClient(USERS.gerente)
    const { data: due } = await admin.from('receivables').select('updated_amount').eq('id', first!.id).single()
    const { error: payError } = await gerente.rpc('receivable_pay', {
      p_receivable: first!.id, p_paid_on: dayBR(0), p_amount: Number(due!.updated_amount), p_method: 'pix',
    })
    expect(payError).toBeNull()
    await admin.from('expenses').insert({ category: 'seguro', vehicle_id: vehicle.id, description: 'Seguro E2E', competence_date: dayBR(3), amount: 123.45 })

    await gotoReady(page, `/veiculos/${vehicle.id}?aba=financeiro`)
    const flow = page.getByTestId('vehicle-flow')
    await expect(flow).toBeVisible()
    await expect(page.getByRole('link', { name: 'Mês a mês' })).toHaveAttribute('aria-current', 'page')
    await page.getByRole('link', { name: 'Semana a semana' }).click()
    await expect(page.getByRole('link', { name: 'Semana a semana' })).toHaveAttribute('aria-current', 'page')
    await expect(page).toHaveURL(/fluxo=semana/)
    await page.getByRole('button', { name: 'Ver tabela: Previsto: receita × despesa' }).click()
    const planned = page.getByRole('table', { name: 'Previsto: receita × despesa' })
    await expect(planned.getByRole('row')).toHaveCount(14) // cabeçalho + 13 semanas
    await expect(planned.getByText(/777,00/).first()).toBeVisible()
    await expect(planned.getByText(/123,45/).first()).toBeVisible()
    await page.getByRole('button', { name: 'Ver tabela: Realizado: recebido × pago' }).click()
    const realized = page.getByRole('table', { name: 'Realizado: recebido × pago' })
    await expect(realized.getByRole('row')).toHaveCount(14)
    await expect(realized.getByText(/777,00/).first()).toBeVisible()
    await expectNoHorizontalOverflow(page)
    expect(errors).toEqual([])
  })
})
