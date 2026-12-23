import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import {
  adminClient, dayBR, DEMO_PASSWORD, gotoReady, login, randomCpf, randomDigits, randomPlate, SUPABASE_URL, trackConsoleErrors, USERS,
} from './helpers'

const created = { rentals: [] as string[], drivers: [] as string[], vehicles: [] as string[], expenses: [] as string[] }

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

/** Cliente com a sessão de um usuário de demonstração (as RPCs exigem usuário autenticado da equipe). */
async function userClient(email: string) {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!key) throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ausente.')
  const client = createClient(SUPABASE_URL, key, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error } = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD })
  if (error) throw error
  return client
}

/** Locação semanal ativa, iniciada há 21 dias (pagamento após o uso): 3 parcelas já vencidas/vencendo hoje. Multa 2% e juros 1% a.m. */
async function activeRental() {
  const driverId = await createDriver(`Financeiro E2E ${randomDigits(5)}`)
  const vehicle = await createVehicle(10_000)
  const { data: rental, error } = await adminClient()
    .from('rentals')
    .insert({
      driver_id: driverId, vehicle_id: vehicle.id, start_date: dayBR(-21), expected_end_date: dayBR(53), billing_period: 'semanal',
      rent_amount: 1000, first_due_date: dayBR(-14), deposit_amount: 500, payment_method: 'pix', late_fine_percent: 2, late_interest_percent: 1,
    })
    .select('id')
    .single()
  if (error) throw error
  created.rentals.push(rental.id)
  const gerente = await userClient(USERS.gerente)
  const { error: actError } = await gerente.rpc('rental_activate', { p_id: rental.id, p_odometer_start: 10_000 })
  if (actError) throw actError
  const { data: first } = await adminClient().from('receivables').select('id').eq('rental_id', rental.id).eq('installment_number', 1).single()
  return { rentalId: rental.id, driverId, vehicle, firstReceivable: first!.id }
}

test.afterAll(async () => {
  const admin = adminClient()
  if (created.rentals.length) {
    for (const table of ['receivable_adjustments', 'payments', 'deposit_movements'] as const) {
      const column = table === 'deposit_movements' ? 'rental_id' : 'receivable_id'
      if (column === 'rental_id') await admin.from(table).delete().in('rental_id', created.rentals)
      else {
        const { data } = await admin.from('receivables').select('id').in('rental_id', created.rentals)
        const ids = (data ?? []).map((r) => r.id)
        if (ids.length) await admin.from(table).delete().in('receivable_id', ids)
      }
    }
    for (const table of ['receivables', 'rental_events', 'rental_vehicles'] as const) {
      await admin.from(table).delete().in('rental_id', created.rentals)
    }
    await admin.from('rentals').delete().in('id', created.rentals)
  }
  if (created.expenses.length) await admin.from('expenses').delete().in('id', created.expenses)
  if (created.vehicles.length) {
    await admin.from('maintenance_records').delete().in('vehicle_id', created.vehicles)
    await admin.from('vehicles').delete().in('id', created.vehicles)
  }
  if (created.drivers.length) await admin.from('drivers').delete().in('id', created.drivers)
})

test.describe('financeiro', () => {
  test('recebimento com multa e juros sugeridos, recibo, PDF, estorno e caução', async ({ page }) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    const { rentalId, firstReceivable } = await activeRental()

    await login(page, USERS.gerente)
    await gotoReady(page, `/locacoes/${rentalId}?aba=cobrancas`)
    await expect(page.getByText(/Toque em uma parcela para registrar/)).toBeVisible()
    await page.locator(`a[href="/financeiro/parcelas/${firstReceivable}"]`).click()
    await expect(page).toHaveURL(new RegExp(`/financeiro/parcelas/${firstReceivable}$`))
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('Vencido', { exact: true }).first()).toBeVisible()

    // Multa (2% de 1.000) e juros (1% a.m. por 14 dias) sugeridos pelo banco; valor recebido somado
    await page.getByRole('button', { name: 'Registrar recebimento' }).click()
    const pay = page.getByRole('dialog', { name: 'Registrar recebimento' })
    await expect(pay.getByTestId('late-hint')).toContainText('14 dia(s) de atraso')
    await expect(pay.getByLabel('Multa (R$)')).toHaveValue('20,00')
    await expect(pay.getByLabel('Juros (R$)')).toHaveValue('4,67')
    await expect(pay.getByLabel(/^Valor recebido/)).toHaveValue('1.024,67')
    await expect(pay.getByLabel(/^Forma de pagamento/)).toHaveValue('pix')
    await pay.getByLabel(/^Identificação/).fill('E2E-PIX-001')
    await pay.getByRole('button', { name: 'Registrar recebimento' }).click()
    await expect(page.getByText('Recebimento registrado.')).toBeVisible()
    await expect(page.getByText('Pago', { exact: true }).first()).toBeVisible()
    await expect(page.getByText(/Multa · R\$\s20,00/)).toBeVisible()

    // Recibo com valor por extenso e PDF
    await page.getByRole('link', { name: 'Recibo' }).first().click()
    await expect(page).toHaveURL(/\/financeiro\/recebimentos\/[0-9a-f-]{36}$/)
    const paymentId = new URL(page.url()).pathname.split('/').pop() as string
    await expect(page.getByRole('heading', { name: 'RECIBO' })).toBeVisible()
    await expect(page.getByText(/mil e vinte e quatro reais e sessenta e sete centavos/)).toBeVisible()
    const pdf = await page.request.get(`/financeiro/recebimentos/${paymentId}/pdf`)
    expect(pdf.status()).toBe(200)
    expect(pdf.headers()['content-type']).toBe('application/pdf')
    expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF')

    // Estorno: recebimento fica no histórico e a parcela volta a ficar em aberto (multa e juros também estornados)
    await page.getByRole('link', { name: /Voltar para a parcela/ }).click()
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: 'Estornar' }).first().click()
    const reverse = page.getByRole('dialog', { name: /Estornar recebimento/ })
    await reverse.getByLabel(/^Motivo do estorno/).fill('Pix devolvido pelo banco')
    await reverse.getByRole('button', { name: 'Confirmar estorno' }).click()
    await expect(page.getByText('Recebimento estornado.')).toBeVisible()
    await expect(page.getByText('Estornado', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Vencido', { exact: true }).first()).toBeVisible()
    const { data: rc } = await adminClient().from('receivables').select('status, amount_paid, balance_amount').eq('id', firstReceivable).single()
    expect(rc).toMatchObject({ status: 'em_aberto', amount_paid: 0, balance_amount: 1000 })

    // Caução: recebimento separado da receita
    await gotoReady(page, `/locacoes/${rentalId}?aba=caucao`)
    await page.getByRole('button', { name: 'Receber caução' }).click()
    const deposit = page.getByRole('dialog', { name: 'Receber caução' })
    await expect(deposit.getByLabel(/^Valor/)).toHaveValue('500,00')
    await deposit.getByRole('button', { name: 'Registrar' }).click()
    await expect(page.getByText('Movimento da caução registrado.')).toBeVisible()
    await expect(page.getByText(/Saldo em poder da empresa/)).toBeVisible()
    await gotoReady(page, '/financeiro/caucoes?situacao=em_poder')
    await expect(page.locator(`a[href="/locacoes/${rentalId}?aba=caucao"]`)).toBeVisible()

    expect(errors).toEqual([])
  })

  test('despesa operacional, pagamento e relatórios exportados', async ({ page }) => {
    const errors = trackConsoleErrors(page)
    const description = `Seguro frota E2E ${randomDigits(5)}`
    await login(page, USERS.admin)
    await gotoReady(page, '/financeiro/despesas/nova')
    await page.getByLabel(/^Categoria/).selectOption('seguro')
    await page.getByLabel(/^Descrição/).fill(description)
    await page.getByLabel(/^Valor/).fill('123450')
    await expect(page.getByLabel(/^Valor/)).toHaveValue('1.234,50')
    await page.getByRole('button', { name: 'Registrar despesa' }).click()
    await expect(page).toHaveURL(/\/financeiro\/despesas\/[0-9a-f-]{36}$/)
    created.expenses.push(new URL(page.url()).pathname.split('/').pop() as string)
    await expect(page.getByText('A pagar', { exact: true }).first()).toBeVisible()

    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: 'Registrar pagamento' }).click()
    const pay = page.getByRole('dialog', { name: 'Registrar pagamento' })
    await pay.getByLabel(/^Forma de pagamento/).selectOption('boleto')
    await pay.getByRole('button', { name: 'Registrar pagamento' }).click()
    await expect(page.getByText('Pagamento da despesa registrado.')).toBeVisible()
    await expect(page.getByText('Pago', { exact: true }).first()).toBeVisible()

    // Relatório de despesas na tela e exportações
    await gotoReady(page, '/relatorios?relatorio=despesas&periodo=mes')
    await expect(page.getByRole('heading', { name: /Despesas \(manutenção e operacionais\)/ })).toBeVisible()
    await expect(page.getByText(description)).toBeVisible()
    const xlsx = await page.request.get('/relatorios/exportar?relatorio=despesas&periodo=mes&formato=xlsx')
    expect(xlsx.status()).toBe(200)
    expect(xlsx.headers()['content-disposition']).toMatch(/rodatrampo-despesas-.*\.xlsx/)
    expect((await xlsx.body()).subarray(0, 2).toString()).toBe('PK')
    const pdf = await page.request.get('/relatorios/exportar?relatorio=resumo&periodo=mes&formato=pdf')
    expect(pdf.status()).toBe(200)
    expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF')

    // Visão geral com demonstrativos de competência e caixa
    await gotoReady(page, '/financeiro')
    await expect(page.getByRole('heading', { name: 'Competência' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Caixa' })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('operador registra manutenção (atualiza a km), mas não cancela nem acessa o financeiro', async ({ page }) => {
    const vehicle = await createVehicle(10_000)
    await login(page, USERS.operador)
    await gotoReady(page, `/manutencao/nova?veiculo=${vehicle.id}`)
    await expect(page.getByLabel(/^Veículo/)).toHaveValue(vehicle.id)
    await page.getByLabel(/^Categoria/).selectOption({ label: 'Troca de óleo' })
    await expect(page.getByLabel(/^Tipo/)).toHaveValue('preventiva')
    await page.getByLabel(/^Descrição do serviço/).fill('Troca de óleo 5W30 e filtro')
    await page.getByLabel(/^Quilometragem no serviço/).fill('12000')
    await page.getByLabel(/^Mão de obra/).fill('8000')
    await page.getByLabel(/^Peças/).fill('15000')
    await expect(page.getByText(/Total:\s*R\$\s230,00/)).toBeVisible()
    await page.getByRole('button', { name: 'Registrar manutenção' }).click()
    await expect(page).toHaveURL(/\/manutencao\/[0-9a-f-]{36}$/)
    await expect(page.getByText('Manutenção registrada.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Cancelar' })).toHaveCount(0)

    const { data } = await adminClient().from('vehicles').select('odometer_km').eq('id', vehicle.id).single()
    expect(data?.odometer_km).toBe(12_000)

    await gotoReady(page, `/veiculos/${vehicle.id}?aba=manutencao`)
    await expect(page.getByText('Troca de óleo 5W30 e filtro')).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Financeiro' })).toHaveCount(0)

    for (const path of ['/financeiro/despesas', '/financeiro/recebimentos', `/relatorios?relatorio=manutencao_categorias`]) {
      await page.goto(path)
      await expect(page, `${path} deve ser bloqueado`).toHaveURL(/\/sem-permissao/)
    }
  })
})
