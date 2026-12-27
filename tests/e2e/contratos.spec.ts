import { expect, test, type Page } from '@playwright/test'
import { adminClient, DEMO_TENANT, dayBR, gotoReady, login, randomCpf, randomDigits, randomPlate, trackConsoleErrors, USERS } from './helpers'

const created = { rentals: [] as string[], drivers: [] as string[], vehicles: [] as string[] }

/** RENAVAM válido (dígito verificador), só para dados de teste. */
function randomRenavam() {
  const base = `${Math.floor(Math.random() * 9) + 1}${randomDigits(9)}`
  const w = [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const s = base.split('').reduce((acc, d, i) => acc + Number(d) * w[i], 0)
  const r = (s * 10) % 11
  return base + (r === 10 ? 0 : r)
}

async function createDriver(name: string) {
  const phone = `+55119${randomDigits(8)}`
  const { data, error } = await adminClient()
    .from('drivers')
    .insert({
      full_name: name, cpf: randomCpf(), birth_date: '1990-01-01', mobile_phone: phone, whatsapp: phone, marital_status: 'solteiro',
      rg: randomDigits(9), rg_issuer: 'SSP/SP', address_zip: '01001000', address_street: 'Rua de Teste', address_number: '10',
      address_district: 'Centro', address_city: 'São Paulo', address_state: 'SP',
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
    .insert({ brand: 'Teste', model: `Contrato ${plate}`, manufacture_year: 2024, model_year: 2025, color: 'Prata', plate, renavam: randomRenavam(), odometer_km: 5000 })
    .select('id, plate')
    .single()
  if (error) throw error
  created.vehicles.push(data.id)
  return data
}

/** PDF mínimo com dicionário de assinatura digital (fixture; não é uma assinatura real). */
function signedPdfFixture() {
  return Buffer.from(
    '%PDF-1.7\n1 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /ByteRange [0 120 240 60] /Contents <00> >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
    'latin1',
  )
}

const rentalIdFromUrl = (page: Page) => new URL(page.url()).pathname.split('/').pop() as string

test.afterAll(async () => {
  const admin = adminClient()
  if (created.rentals.length) {
    const { data: contracts } = await admin.from('contracts').select('id').in('rental_id', created.rentals)
    const ids = (contracts ?? []).map((c) => c.id)
    if (ids.length) {
      const { data: versions } = await admin.from('contract_versions').select('id').in('contract_id', ids)
      const versionIds = (versions ?? []).map((v) => v.id)
      const { data: docs } = await admin.from('contract_documents').select('storage_path').in('version_id', versionIds)
      await admin.from('contracts').update({ current_version_id: null }).in('id', ids)
      await admin.from('whatsapp_messages').delete().in('contract_version_id', versionIds)
      await admin.from('contract_documents').delete().in('version_id', versionIds)
      await admin.from('contract_versions').update({ superseded_by: null }).in('id', versionIds)
      await admin.from('contract_versions').delete().in('id', versionIds)
      await admin.from('contracts').delete().in('id', ids)
      if (docs?.length) await admin.storage.from('contracts').remove(docs.map((d) => d.storage_path))
    }
    for (const table of ['receivables', 'rental_events', 'rental_vehicles'] as const) {
      await admin.from(table).delete().in('rental_id', created.rentals)
    }
    await admin.from('rentals').delete().in('id', created.rentals)
  }
  if (created.vehicles.length) await admin.from('vehicles').delete().in('id', created.vehicles)
  if (created.drivers.length) await admin.from('drivers').delete().in('id', created.drivers)
})

test.describe('contratos', () => {
  test('locação gera o contrato; entrega manual; upload do PDF assinado; ativação', async ({ page }) => {
    test.setTimeout(120_000)
    const errors = trackConsoleErrors(page)
    const name = `Motorista Contrato ${randomDigits(5)}`
    const driverId = await createDriver(name)
    const vehicle = await createVehicle()

    await login(page, USERS.operador)
    await gotoReady(page, `/locacoes/nova?motorista=${driverId}&veiculo=${vehicle.id}`)
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByLabel(/^Início/).fill(dayBR(0))
    await page.getByLabel(/^Término previsto/).fill(dayBR(27))
    await page.getByLabel(/^Aluguel semanal/).fill('65000')
    await page.getByLabel(/^Primeiro vencimento/).fill(dayBR(7))
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByRole('heading', { name: 'Condições' })).toBeVisible()
    await page.getByRole('button', { name: 'Cadastrar locação' }).click()

    await expect(page).toHaveURL(/\/locacoes\/[0-9a-f-]{36}$/)
    const rentalId = rentalIdFromUrl(page)
    created.rentals.push(rentalId)
    await expect(page.getByText('Locação cadastrada e contrato gerado.')).toBeVisible()
    await expect(page.getByText('Contrato gerado').first()).toBeVisible()

    // Aba Contrato: versão 1 gerada com o PDF original e hash
    await gotoReady(page, `/locacoes/${rentalId}?aba=contrato`)
    await expect(page.getByRole('heading', { name: /CTR-\d{6} · versão 1/ })).toBeVisible()
    await expect(page.getByText('Documento gerado').first()).toBeVisible()
    await expect(page.getByText(/pendente de revisão jurídica/).first()).toBeVisible()
    await expect(page.getByText(/SHA-256 [0-9a-f]{16}/).first()).toBeVisible()

    // Sem integração configurada, o envio automático fica desativado (nada é simulado)
    await expect(page.getByRole('button', { name: 'Enviar contrato pelo WhatsApp' })).toBeDisabled()
    await expect(page.getByText(/a integração com o WhatsApp não está configurada/)).toBeVisible()

    // O PDF original é servido com conferência de integridade
    const href = await page.getByRole('link', { name: 'Baixar' }).first().getAttribute('href')
    const pdf = await page.request.get(href!)
    expect(pdf.status()).toBe(200)
    expect(pdf.headers()['content-type']).toBe('application/pdf')
    expect(pdf.headers()['x-content-sha256']).toMatch(/^[0-9a-f]{64}$/)
    expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-')

    // Entrega manual: aguardando assinatura (enviar não é assinar)
    await page.getByRole('button', { name: 'Registrar entrega manual' }).click()
    const manual = page.getByRole('dialog', { name: 'Registrar entrega manual' })
    await expect(manual.getByRole('link', { name: 'Abrir conversa com mensagem pronta' })).toHaveAttribute('href', /^https:\/\/wa\.me\/55\d+\?text=/)
    await manual.getByLabel(/Meio de entrega/).selectOption('presencial')
    await manual.getByRole('button', { name: 'Registrar entrega' }).click()
    await expect(page.getByText('Entrega registrada. Contrato aguardando assinatura.')).toBeVisible()
    await expect(page.getByText('Aguardando assinatura').first()).toBeVisible()

    // Upload do PDF assinado
    await page.getByRole('button', { name: 'Registrar contrato assinado' }).click()
    const signed = page.getByRole('dialog', { name: 'Registrar contrato assinado' })
    await signed.getByLabel(/PDF assinado/).setInputFiles({ name: 'contrato-assinado.pdf', mimeType: 'application/pdf', buffer: signedPdfFixture() })
    await expect(signed.getByText('Assinatura digital encontrada no arquivo.')).toBeVisible()
    await signed.getByRole('button', { name: 'Registrar assinado' }).click()
    await expect(signed.getByText('Confirme que conferiu a assinatura no validador oficial.').first()).toBeVisible()
    await signed.getByLabel(/Conferi a assinatura do motorista/).check()
    await signed.getByRole('button', { name: 'Registrar assinado' }).click()
    await expect(page.getByText(/Contrato assinado registrado/)).toBeVisible()
    await expect(page.getByText('Assinado', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('PDF assinado', { exact: true })).toBeVisible()
    await expect(page.getByText('Contrato assinado', { exact: true }).first()).toBeVisible()
    // Operador não cancela contrato
    await expect(page.getByRole('button', { name: 'Cancelar contrato' })).toHaveCount(0)

    // Ativação com contrato assinado
    await page.getByRole('button', { name: 'Ativar' }).click()
    const activate = page.getByRole('dialog', { name: 'Ativar locação' })
    await expect(activate.getByText(/ainda não foi assinado/)).toHaveCount(0)
    await activate.getByRole('button', { name: 'Ativar e gerar parcelas' }).click()
    await expect(page.getByText(/Locação ativada\. 4 parcela/)).toBeVisible()

    // Lista de contratos e aba do motorista
    await gotoReady(page, '/contratos?situacao=assinados')
    await expect(page.getByText(name).filter({ visible: true }).first()).toBeVisible()
    await gotoReady(page, `/motoristas/${driverId}?aba=contratos`)
    await expect(page.getByRole('link', { name: /Baixar contrato assinado CTR-/ })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('gerente gera contrato de locação antiga e cancela; a locação volta ao pré-cadastro', async ({ page }) => {
    const driverId = await createDriver(`Motorista Cancelamento ${randomDigits(5)}`)
    const vehicle = await createVehicle()
    const { data: rental, error } = await adminClient()
      .from('rentals')
      .insert({ driver_id: driverId, vehicle_id: vehicle.id, start_date: dayBR(1), expected_end_date: dayBR(30), first_due_date: dayBR(8), billing_period: 'semanal', rent_amount: 600 })
      .select('id')
      .single()
    if (error) throw error
    created.rentals.push(rental.id)

    await login(page, USERS.gerente)
    await gotoReady(page, `/locacoes/${rental.id}?aba=contrato`)
    await expect(page.getByText('Nenhum contrato gerado')).toBeVisible()
    await page.getByRole('button', { name: 'Gerar contrato' }).click()
    const generate = page.getByRole('dialog', { name: 'Gerar contrato' })
    await expect(generate.getByRole('radio', { name: /^Contrato de locação Locação simples/ })).toBeChecked()
    await expect(generate.getByText(/termo de vistoria não acompanha o contrato/)).toBeVisible()
    await generate.getByRole('button', { name: 'Gerar contrato' }).click()
    await expect(page.getByText(/Contrato de locação CTR-\d{6} versão 1 gerado/)).toBeVisible()

    // Nova versão com o outro modelo: locação + compra
    await page.getByRole('button', { name: 'Gerar nova versão' }).click()
    const again = page.getByRole('dialog', { name: 'Gerar nova versão' })
    await again.getByRole('radio', { name: /^Contrato de locação \+ compra/ }).check()
    await again.getByRole('button', { name: 'Gerar contrato' }).click()
    await expect(page.getByText(/Contrato de locação \+ compra CTR-\d{6} versão 2 gerado/)).toBeVisible()
    await expect(page.getByText(/Contrato de locação \+ compra · versão \d+ · pendente de revisão jurídica/)).toBeVisible()
    const { data: kind } = await adminClient().from('rentals').select('contract_kind').eq('id', rental.id).single()
    expect(kind?.contract_kind).toBe('locacao_compra')
    await expect(page.getByRole('heading', { name: 'Versões anteriores' })).toBeVisible()
    await expect(page.getByText('Substituído por nova versão')).toBeVisible()

    await page.getByRole('button', { name: 'Cancelar contrato' }).click()
    const dialog = page.getByRole('dialog', { name: 'Cancelar contrato' })
    await dialog.getByLabel(/Motivo/).fill('Motorista desistiu antes da entrega')
    await dialog.getByRole('button', { name: 'Cancelar contrato' }).click()
    await expect(page.getByText('Contrato cancelado.')).toBeVisible()
    await expect(page.getByText('Cancelado', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Pré-cadastro').first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Gerar contrato' })).toBeVisible()
  })

  test('administrador: modelos de contrato, rascunho com validação de campos e prévia', async ({ page }, testInfo) => {
    // Um rascunho por tipo de contrato: roda em um único projeto para não concorrer.
    test.skip(testInfo.project.name !== 'desktop', 'somente desktop')
    await adminClient().from('contract_templates').delete().eq('tenant_id', DEMO_TENANT).is('published_at', null)
    await login(page, USERS.admin)
    await gotoReady(page, '/configuracoes/contratos')
    const locacao = page.getByRole('region', { name: 'Contrato de locação', exact: true })
    const compra = page.getByRole('region', { name: 'Contrato de locação + compra' })
    await expect(locacao.getByText(/v\d+ · Contrato de locação$/)).toBeVisible()
    await expect(locacao.getByText(/v1 · Contrato de locação de veículo/)).toBeVisible()
    await expect(locacao.getByText('Histórico')).toBeVisible()
    await expect(compra.getByText(/v\d+ · Contrato de locação \+ compra/)).toBeVisible()
    await expect(page.getByText('Em uso', { exact: true })).toHaveCount(2)
    await expect(page.getByText('Não configurado')).toBeVisible()

    for (const region of [locacao, compra]) {
      const preview = await page.request.get(await region.getByRole('link', { name: 'Prévia' }).first().getAttribute('href') as string)
      expect(preview.status()).toBe(200)
      expect(preview.headers()['content-type']).toBe('application/pdf')
    }

    await locacao.getByRole('button', { name: /Nova versão a partir da v\d+/ }).click()
    await expect(page).toHaveURL(/\/configuracoes\/contratos\/[0-9a-f-]{36}$/)
    await expect(page.getByText('Contrato de locação · rascunho')).toBeVisible()
    await expect(page.getByText(/Modelo em seções/)).toBeVisible()
    await page.getByLabel('Texto').first().fill('LOCADORA: {{locador.razao_social}}. LOCATÁRIO: {{motorista.nome}}.')
    await expect(page.getByText('Campos desconhecidos: {{motorista.nome}}.')).toBeVisible()
    await page.getByRole('button', { name: 'Salvar rascunho' }).click()
    await expect(page.getByText(/Campos desconhecidos no modelo/).first()).toBeVisible()
    await page.getByLabel('Texto').first().fill('LOCADORA: {{locador.razao_social}}. LOCATÁRIO: {{locatario.nome}}.')
    await page.getByRole('button', { name: 'Salvar rascunho' }).click()
    await expect(page.getByText('Rascunho salvo.')).toBeVisible()

    await page.getByRole('button', { name: 'Excluir rascunho' }).click()
    await page.getByRole('dialog', { name: 'Excluir rascunho' }).getByRole('button', { name: 'Excluir' }).click()
    await expect(page).toHaveURL(/\/configuracoes\/contratos$/)
    await expect(page.getByText('Rascunho', { exact: true })).toHaveCount(0)
  })
})
