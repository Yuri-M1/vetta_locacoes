import path from 'node:path'
import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import {
  adminClient, dayBR, DEMO_TENANT, DEMO_PASSWORD, expectNoHorizontalOverflow, gotoReady, login, randomCpf, randomDigits, randomPlate, SUPABASE_URL,
  trackConsoleErrors, USERS,
} from './helpers'

/*
 * Ajustes de 2026-12: foto do motorista, locador pessoa física, edição/exclusão de parcelas,
 * despesas do veículo (pontuais e recorrentes), manutenções previstas e previsão financeira.
 */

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

async function createVehicle() {
  const plate = randomPlate()
  const { data, error } = await adminClient()
    .from('vehicles')
    .insert({ brand: 'Teste', model: `Ajustes ${plate}`, manufacture_year: 2024, model_year: 2024, color: 'Prata', plate, odometer_km: 20_000 })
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

/** Locação semanal ativa começando hoje (parcelas futuras de R$ 1.000,00). */
async function activeRental() {
  const driverId = await createDriver(`Ajustes E2E ${randomDigits(5)}`)
  const vehicle = await createVehicle()
  const { data: rental, error } = await adminClient()
    .from('rentals')
    .insert({
      driver_id: driverId, vehicle_id: vehicle.id, start_date: dayBR(0), expected_end_date: dayBR(27), billing_period: 'semanal',
      rent_amount: 1000, first_due_date: dayBR(7), deposit_amount: 0, payment_method: 'pix',
    })
    .select('id')
    .single()
  if (error) throw error
  created.rentals.push(rental.id)
  const gerente = await userClient(USERS.gerente)
  const { error: actError } = await gerente.rpc('rental_activate', { p_id: rental.id, p_odometer_start: 20_000 })
  if (actError) throw actError
  const { data: list } = await adminClient().from('receivables').select('id, installment_number, due_date')
    .eq('rental_id', rental.id).eq('kind', 'aluguel').order('installment_number')
  return { rentalId: rental.id, vehicle, receivables: list ?? [] }
}

test.afterAll(async () => {
  const admin = adminClient()
  if (created.rentals.length) {
    const { data } = await admin.from('receivables').select('id').in('rental_id', created.rentals)
    const ids = (data ?? []).map((r) => r.id)
    if (ids.length) {
      await admin.from('receivable_adjustments').delete().in('receivable_id', ids)
      await admin.from('payments').delete().in('receivable_id', ids)
    }
    for (const table of ['receivables', 'rental_events', 'rental_vehicles', 'deposit_movements'] as const) {
      await admin.from(table).delete().in('rental_id', created.rentals)
    }
    await admin.from('rentals').delete().in('id', created.rentals)
  }
  if (created.vehicles.length) {
    await admin.from('maintenance_records').delete().in('vehicle_id', created.vehicles)
    await admin.from('planned_maintenances').delete().in('vehicle_id', created.vehicles)
    await admin.from('expenses').delete().in('vehicle_id', created.vehicles)
    await admin.from('expense_recurrences').delete().in('vehicle_id', created.vehicles)
    await admin.from('vehicles').delete().in('id', created.vehicles)
  }
  if (created.drivers.length) {
    const { data: docs } = await admin.from('driver_documents').select('storage_path, thumb_path').in('driver_id', created.drivers)
    const paths = (docs ?? []).flatMap((d) => [d.storage_path, d.thumb_path]).filter((p): p is string => Boolean(p))
    if (paths.length) await admin.storage.from('drivers').remove(paths)
    await admin.from('driver_documents').delete().in('driver_id', created.drivers)
    await admin.from('drivers').delete().in('id', created.drivers)
  }
})

test.describe('ajustes', () => {
  test('foto do motorista: envia pelo botão da câmera e aparece no cabeçalho', async ({ page }) => {
    const errors = trackConsoleErrors(page)
    const driverId = await createDriver(`Foto E2E ${randomDigits(5)}`)
    await login(page, USERS.operador)
    await gotoReady(page, `/motoristas/${driverId}`)
    await expect(page.getByRole('button', { name: 'Adicionar foto do motorista' })).toBeVisible()
    await page.getByLabel('Foto do motorista', { exact: true }).setInputFiles(path.join(__dirname, 'fixtures', 'foto-teste.jpg'))
    await expect(page.getByText('Foto atualizada.')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('img', { name: /^Foto de Foto E2E/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Trocar foto do motorista' })).toBeVisible()
    const { data } = await adminClient().from('driver_documents').select('kind, mime_type').eq('driver_id', driverId)
    expect(data).toEqual([expect.objectContaining({ kind: 'foto_perfil', mime_type: expect.stringMatching(/^image\//) })])
    expect(errors).toEqual([])
  })

  test('locador pessoa física: CPF e qualificação no cadastro da empresa', async ({ page }) => {
    const admin = adminClient()
    const { data: before, error } = await admin.from('company_settings').select('*').eq('tenant_id', DEMO_TENANT).single()
    if (error) throw error
    try {
      await login(page, USERS.admin)
      await gotoReady(page, '/configuracoes/empresa')
      await page.getByLabel(/^Tipo de locador/).selectOption('pf')
      await expect(page.getByLabel(/^CNPJ/)).toHaveCount(0)
      await page.getByLabel(/^Nome completo/).fill('Maria Teste da Silva (DEMO)')
      await page.getByRole('textbox', { name: 'CPF', exact: true }).fill('11111111111')
      await page.getByRole('textbox', { name: 'CPF', exact: true }).blur()
      await expect(page.getByText('CPF inválido.')).toBeVisible()
      const cpf = randomCpf()
      await page.getByRole('textbox', { name: 'CPF', exact: true }).fill(cpf)
      await page.getByLabel('Nacionalidade').fill('brasileira')
      await page.getByLabel('Estado civil').selectOption('casado')
      await page.getByLabel('Profissão').fill('empresária')
      await page.getByRole('button', { name: 'Salvar alterações' }).click()
      await expect(page.getByText('Dados da empresa salvos.')).toBeVisible()
      const { data: after } = await admin.from('company_settings').select('person_type, cpf, legal_name, marital_status').eq('tenant_id', DEMO_TENANT).single()
      expect(after).toEqual({ person_type: 'pf', cpf, legal_name: 'Maria Teste da Silva (DEMO)', marital_status: 'casado' })

      await page.reload()
      await expect(page.getByLabel(/^Tipo de locador/)).toHaveValue('pf')
      await expect(page.getByLabel(/^Nome completo/)).toHaveValue('Maria Teste da Silva (DEMO)')
    } finally {
      const { id: _id, created_at: _c, updated_at: _u, ...restore } = before
      void _id; void _c; void _u
      await admin.from('company_settings').update(restore).eq('tenant_id', DEMO_TENANT)
    }
  })

  test('parcelas: editar vencimento e desconto e excluir uma parcela', async ({ page }) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    const { rentalId, receivables } = await activeRental()
    expect(receivables.length).toBeGreaterThanOrEqual(3)
    const second = receivables[1]
    const last = receivables[receivables.length - 1]

    await login(page, USERS.gerente)
    await gotoReady(page, `/financeiro/parcelas/${second.id}`)
    await page.getByRole('button', { name: 'Editar parcela' }).click()
    const dialog = page.getByRole('dialog', { name: /^Editar/ })
    await dialog.getByLabel(/^Vencimento/).fill(dayBR(10))
    await dialog.getByLabel('Desconto (R$)').fill('150,00')
    await expect(dialog.getByTestId('edit-total')).toHaveText(/850,00/)
    await dialog.getByLabel(/^Motivo da alteração/).fill('Negociado com o motorista')
    await dialog.getByRole('button', { name: 'Salvar parcela' }).click()
    await expect(page.getByText('Parcela atualizada.')).toBeVisible()

    const { data: edited } = await adminClient().from('receivables').select('due_date, updated_amount').eq('id', second.id).single()
    expect(edited?.due_date).toBe(dayBR(10))
    expect(Number(edited?.updated_amount)).toBe(850)

    await gotoReady(page, `/financeiro/parcelas/${last.id}`)
    await page.getByRole('button', { name: 'Excluir' }).click()
    const del = page.getByRole('dialog', { name: /^Excluir/ })
    await del.getByLabel(/^Motivo da exclusão/).fill('Contrato encurtado em acordo')
    await del.getByRole('button', { name: 'Excluir parcela' }).click()
    await expect(page).toHaveURL(new RegExp(`/locacoes/${rentalId}\\?aba=cobrancas`))
    const { data: gone } = await adminClient().from('receivables').select('id').eq('id', last.id)
    expect(gone).toEqual([])

    const { data: events } = await adminClient().from('rental_events').select('kind').eq('rental_id', rentalId)
      .in('kind', ['parcela_editada', 'parcela_excluida'])
    expect((events ?? []).map((e) => e.kind).sort()).toEqual(['parcela_editada', 'parcela_excluida'])
    expect(errors).toEqual([])
  })

  test('despesa recorrente do veículo: lançamentos futuros e aba do veículo', async ({ page }) => {
    const errors = trackConsoleErrors(page)
    const vehicle = await createVehicle()
    await login(page, USERS.gerente)
    await gotoReady(page, `/financeiro/despesas/nova?veiculo=${vehicle.id}&tipo=recorrente`)
    await page.getByLabel(/^Categoria/).selectOption('rastreador')
    await expect(page.getByLabel(/^Veículo/)).toHaveValue(vehicle.id)
    await page.getByLabel(/^Descrição/).fill('Locação do rastreador')
    await page.getByLabel(/^Valor de cada lançamento/).fill('89,90')
    await page.getByLabel(/^Repetição/).selectOption('mensal')
    await page.getByLabel(/^Primeiro lançamento/).fill(dayBR(5))
    await page.getByRole('button', { name: 'Criar despesa recorrente' }).click()
    await expect(page).toHaveURL(/\/financeiro\/despesas\/recorrentes\/[0-9a-f-]{36}$/)

    const { data: occurrences } = await adminClient().from('expenses').select('competence_date, amount, status')
      .eq('vehicle_id', vehicle.id).order('competence_date')
    expect(occurrences?.length).toBeGreaterThanOrEqual(12)
    expect(occurrences?.[0]).toEqual({ competence_date: dayBR(5), amount: 89.9, status: 'pendente' })

    await gotoReady(page, `/veiculos/${vehicle.id}?aba=manutencao`)
    const section = page.getByTestId('vehicle-expenses')
    await expect(section.getByText('Locação do rastreador').first()).toBeVisible()
    await expect(section.getByRole('link', { name: 'Despesa pontual' })).toBeVisible()
    await expectNoHorizontalOverflow(page)

    // O primeiro lançamento pode ser alterado: os lançamentos a pagar são refeitos a partir da nova data.
    const { data: rec } = await adminClient().from('expense_recurrences').select('id').eq('vehicle_id', vehicle.id).single()
    await gotoReady(page, `/financeiro/despesas/recorrentes/${rec!.id}/editar`)
    await page.getByLabel(/^Primeiro lançamento/).fill(dayBR(8))
    await expect(page.getByText(/Os lançamentos a pagar fora das novas datas serão cancelados/)).toBeVisible()
    await page.getByRole('button', { name: 'Salvar alterações' }).click()
    await expect(page).toHaveURL(new RegExp(`/financeiro/despesas/recorrentes/${rec!.id}$`))
    const { data: moved } = await adminClient().from('expenses').select('competence_date')
      .eq('recurrence_id', rec!.id).neq('status', 'cancelado').order('competence_date')
    expect(moved?.[0]?.competence_date).toBe(dayBR(8))
    expect(errors).toEqual([])
  })

  test('manutenção prevista: entra na previsão e sai ao registrar a realização', async ({ page }) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    const vehicle = await createVehicle()
    const { data: category } = await adminClient().from('maintenance_categories').select('id, name').eq('tenant_id', DEMO_TENANT).eq('active', true).limit(1).single()

    await login(page, USERS.gerente)
    await gotoReady(page, `/manutencao/previstas/nova?veiculo=${vehicle.id}`)
    await page.getByLabel(/^Categoria/).selectOption(category!.id)
    await page.getByLabel(/^Descrição/).fill('Troca de óleo prevista')
    await page.getByLabel(/^Data prevista/).fill(dayBR(20))
    await page.getByLabel(/^Custo estimado/).fill('320,00')
    await page.getByRole('button', { name: 'Registrar manutenção prevista' }).click()
    await expect(page).toHaveURL(/\/manutencao\/previstas\/[0-9a-f-]{36}$/)
    const plannedId = page.url().split('/').pop()!
    await expect(page.getByText('Prevista', { exact: true })).toBeVisible()

    // Previsão financeira do veículo mostra a estimativa
    await gotoReady(page, `/financeiro/previsao?veiculo=${vehicle.id}`)
    await expect(page.getByTestId('planned-list').getByText('Troca de óleo prevista')).toBeVisible()
    await expect(page.getByTestId('forecast-table')).toContainText(/-R\$\s320,00/)
    await expectNoHorizontalOverflow(page)

    // Registrar a realização a partir da previsão
    await gotoReady(page, `/manutencao/previstas/${plannedId}`)
    await page.getByRole('link', { name: 'Registrar realização' }).click()
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('planned-notice')).toContainText('Troca de óleo prevista')
    await expect(page.getByLabel(/^Descrição do serviço/)).toHaveValue('Troca de óleo prevista')
    await page.getByLabel('Mão de obra (R$)').fill('300,00')
    await page.getByRole('button', { name: 'Registrar manutenção' }).click()
    await expect(page).toHaveURL(/\/manutencao\/[0-9a-f-]{36}$/)

    const { data: planned } = await adminClient().from('planned_maintenances').select('status').eq('id', plannedId).single()
    expect(planned?.status).toBe('realizada')
    await gotoReady(page, `/veiculos/${vehicle.id}?aba=manutencao`)
    // Seções sem registro não aparecem: sem previstas, só o histórico com a manutenção realizada.
    await expect(page.getByRole('heading', { name: 'Histórico de manutenções' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Manutenções previstas' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Outras despesas do veículo' })).toHaveCount(0)
    await expect(page.getByText('Sem registro', { exact: true })).toHaveCount(0)
    expect(errors).toEqual([])
  })
})
