import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { adminClient, DEMO_TENANT, expectNoHorizontalOverflow, gotoReady, login, randomCpf, randomDigits, randomPlate, trackConsoleErrors, USERS } from './helpers'

/*
 * Cadastro do motorista interessado (01/01/2027): o botão "Cadastre-se" do anúncio pago abre
 * cadastromotorista.rodatrampo.com/{código} (aqui, /cadastro-motorista/{código}); o administrador da
 * locadora analisa em Motoristas › Interessados, aprova ou reprova e cadastra como motorista.
 * O Resend não está configurado nos testes: nenhum e-mail sai de verdade.
 */

const PHOTO = path.join(__dirname, 'fixtures', 'foto-teste.jpg')
const created = { vehicles: [] as string[], drivers: [] as string[] }
let code = ''
let pausedCode = ''
let vehicleLabel = ''
let leadName = ''
let companyName = ''

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  const admin = adminClient()
  const { data: cs } = await admin.from('company_settings').select('trade_name, legal_name').eq('tenant_id', DEMO_TENANT).single()
  companyName = cs?.trade_name?.trim() || cs?.legal_name?.trim() || 'Locadora'
  const insertVehicle = async (model: string) => {
    const { data, error } = await admin.from('vehicles')
      .insert({ brand: 'BYD', model, manufacture_year: 2024, model_year: 2025, color: 'Cinza', plate: randomPlate(), fuel: 'eletrico', odometer_km: 1000 })
      .select('id').single()
    if (error) throw error
    created.vehicles.push(data.id)
    return data.id as string
  }
  const model = `Dolphin ${randomDigits(4)}`
  vehicleLabel = `BYD ${model} 2024/2025`
  const v1 = await insertVehicle(model)
  const v2 = await insertVehicle(`Seal ${randomDigits(4)}`)
  const { data: l1, error: e1 } = await admin.from('vehicle_listings')
    .insert({ vehicle_id: v1, weekly_price: 1590, deposit_amount: 4000, deposit_installments: 4, maintenance_by: 'locador', insurance_by: 'locador' })
    .select('public_code').single()
  if (e1) throw e1
  code = l1.public_code
  const { data: l2, error: e2 } = await admin.from('vehicle_listings')
    .insert({ vehicle_id: v2, weekly_price: 1800, maintenance_by: 'motorista', insurance_by: 'motorista', active: false })
    .select('public_code').single()
  if (e2) throw e2
  pausedCode = l2.public_code
})

test.afterAll(async () => {
  const admin = adminClient()
  if (!created.vehicles.length) return
  const { data: leads } = await admin.from('driver_leads').select('id').in('vehicle_id', created.vehicles)
  const ids = (leads ?? []).map((l) => l.id)
  if (ids.length) {
    const { data: files } = await admin.from('driver_lead_files').select('storage_path').in('lead_id', ids)
    const paths = (files ?? []).map((f) => f.storage_path)
    if (paths.length) await admin.storage.from('driver-leads').remove(paths)
    await admin.from('driver_leads').delete().in('id', ids)
  }
  for (const id of created.drivers) await admin.from('drivers').delete().eq('id', id)
  await admin.from('vehicle_listings').delete().in('vehicle_id', created.vehicles)
  await admin.from('vehicles').delete().in('id', created.vehicles)
})

const yesNo = (page: Page, question: RegExp, answer: 'Sim' | 'Não') =>
  page.getByRole('group', { name: question }).getByText(answer, { exact: true }).click()

async function next(page: Page, heading: string) {
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('heading', { name: heading })).toBeVisible()
}

test.describe('motorista interessado', () => {
  test('motorista preenche o cadastro pelo link do anúncio', async ({ page }, info) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    // Limite de cadastros por conexão: cada execução usa um "IP" próprio (a Cloudflare sobrescreve este cabeçalho em produção).
    await page.setExtraHTTPHeaders({ 'cf-connecting-ip': `10.${randomDigits(2)}.${randomDigits(2)}.${randomDigits(2)}` })
    leadName = `Interessado ${info.project.name === 'desktop' ? 'Desk' : 'Cel'} ${randomDigits(5)}`

    await gotoReady(page, `/cadastro-motorista/${code}?utm_source=meta&utm_campaign=e2e`)
    await expect(page.getByTestId('lead-vehicle')).toHaveText(vehicleLabel)
    await expect(page.getByTestId('lead-company')).toHaveText(companyName)

    // Etapa 1
    await page.getByLabel(/^Nome completo/).fill(leadName)
    await page.getByLabel(/^RG/).fill('123456789')
    await page.getByLabel(/^CPF/).fill(randomCpf())
    await page.getByLabel(/^Nº para contato/).fill('21999990025')
    await page.getByLabel(/^E-mail/).fill(`interessado${randomDigits(5)}@teste.local`)
    await page.getByLabel(/Instagram/).fill('@motorista.teste')
    await next(page, 'Endereço')

    // Etapa 2: o comprovante é obrigatório
    await page.getByLabel(/^Endereço de moradia/).fill('Rua das Flores, 100, Centro, Rio de Janeiro - RJ')
    await page.getByText('O carro dorme no mesmo endereço de moradia').click()
    await expect(page.getByLabel(/^Endereço de pernoite/)).toHaveValue('Rua das Flores, 100, Centro, Rio de Janeiro - RJ')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText('Anexe o comprovante de residência.')).toBeVisible()
    await page.getByTestId('picker-files_comprovante_residencia').locator('input[type=file]').setInputFiles(PHOTO)
    await expect(page.getByText('foto-teste.jpg')).toBeVisible()
    await next(page, 'Sua rotina')

    // Etapa 3
    await page.getByLabel(/^KMs rodados/).fill('250')
    await page.getByLabel('Início').fill('06:00')
    await page.getByLabel('Fim').fill('18:00')
    await page.getByRole('group', { name: /^Em quais aplicativos/ }).getByText('Uber', { exact: true }).click()
    await page.getByRole('group', { name: /^Há quanto tempo/ }).getByText('2 a 4 anos').click()
    await yesNo(page, /^Categoria Black/, 'Não')
    await yesNo(page, /^Faz corridas particulares/, 'Sim')
    await yesNo(page, /^Possui garagem/, 'Sim')
    await yesNo(page, /^Consegue arcar/, 'Sim')
    await yesNo(page, /^Experiência com carro elétrico/, 'Não')
    await yesNo(page, /^Possui outra atividade/, 'Sim')
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText('Conte qual é a outra atividade.')).toBeVisible()
    await page.getByLabel(/^Qual atividade/).fill('Eletricista')
    await expect(page.getByLabel(/^Qual modelo de interesse/)).toHaveValue(vehicleLabel)
    await next(page, 'Referências')

    // Etapa 4
    await page.getByLabel(/^Nome/).nth(0).fill('Maria Silva')
    await page.getByLabel(/^Número/).nth(0).fill('21988880001')
    await page.getByLabel(/^Parentesco/).nth(0).fill('Mãe')
    await page.getByLabel(/^Nome/).nth(1).fill('Pedro Souza')
    await page.getByLabel(/^Número/).nth(1).fill('21988880002')
    await next(page, 'Documentos')

    // Etapa 5
    await page.getByTestId('picker-files_cnh').locator('input[type=file]').setInputFiles(PHOTO)
    await page.getByLabel(new RegExp(`Declaro que as informações são verdadeiras e autorizo a ${companyName.replace(/[()]/g, '\\$&')}`)).check()
    if (info.project.name === 'celular-360') await expectNoHorizontalOverflow(page)
    await page.getByRole('button', { name: 'Enviar cadastro' }).click()
    await expect(page.getByTestId('lead-success')).toBeVisible({ timeout: 40_000 })
    await expect(page.getByText('Cadastro enviado!')).toBeVisible()
    expect(errors).toEqual([])

    const { data: lead } = await adminClient().from('driver_leads').select('status, utm, apps, other_occupation_detail, parking_address')
      .eq('full_name', leadName).single()
    expect(lead?.status).toBe('em_analise')
    expect(lead?.utm).toEqual({ utm_source: 'meta', utm_campaign: 'e2e' })
    expect(lead?.apps).toEqual(['uber'])
    expect(lead?.other_occupation_detail).toBe('Eletricista')
  })

  test('administrador analisa, reprova com motivo, aprova e cadastra como motorista', async ({ page }, info) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    await login(page, USERS.admin)
    await gotoReady(page, '/motoristas')
    await page.getByTestId('leads-link').click()
    await expect(page.getByRole('heading', { name: 'Interessados' })).toBeVisible()
    await page.getByRole('link', { name: new RegExp(leadName) }).click()
    await expect(page.getByRole('heading', { name: leadName })).toBeVisible()
    await expect(page.getByTestId('lead-files').locator('li')).toHaveCount(2)
    await expect(page.getByText('Rua das Flores, 100, Centro, Rio de Janeiro - RJ')).toBeVisible()
    await expect(page.getByText('utm_source=meta · utm_campaign=e2e')).toBeVisible()

    if (info.project.name === 'celular-360') {
      await expectNoHorizontalOverflow(page)
      return // o fluxo completo da análise roda no desktop
    }

    await page.getByRole('button', { name: 'Reprovar' }).click()
    await page.getByRole('button', { name: 'Confirmar reprovação' }).click()
    await expect(page.getByText(/Explique ao motorista o motivo/)).toBeVisible()
    await page.getByLabel(/^Motivo da reprovação/).fill('A foto da CNH está ilegível. Envie frente e verso.')
    await page.getByRole('button', { name: 'Confirmar reprovação' }).click()
    await expect(page.getByText(/^Cadastro reprovado/)).toBeVisible()
    await expect(page.getByText('A foto da CNH está ilegível. Envie frente e verso.')).toBeVisible()

    await page.getByRole('button', { name: 'Aprovar' }).click()
    await page.getByRole('button', { name: 'Confirmar aprovação' }).click()
    await expect(page.getByText(/^Cadastro aprovado/)).toBeVisible()

    await page.getByRole('link', { name: 'Cadastrar como motorista' }).click()
    await expect(page).toHaveURL(/\/motoristas\/novo\?interessado=/)
    await page.waitForLoadState('networkidle')
    await expect(page.getByLabel(/^Nome completo/)).toHaveValue(leadName)
    await page.getByLabel(/Data de nascimento/).fill('1990-05-10')
    await next(page, 'Contato e endereço')
    await expect(page.getByLabel(/^Celular/)).toHaveValue('(21) 99999-0025')
    await next(page, 'CNH')
    await page.getByLabel(/Número da CNH/).fill(`9${randomDigits(10)}`)
    await page.getByLabel(/^Validade/).fill('2031-01-31')
    await next(page, 'Profissional')
    await page.getByRole('button', { name: 'Cadastrar motorista' }).click()
    await expect(page).toHaveURL(/\/motoristas\/[0-9a-f-]{36}\?aba=documentos/)
    created.drivers.push(page.url().match(/motoristas\/([0-9a-f-]{36})/)![1])

    const { data: lead } = await adminClient().from('driver_leads').select('id, driver_id, status').eq('full_name', leadName).single()
    expect(lead?.status).toBe('aprovado')
    expect(lead?.driver_id).toBe(created.drivers.at(-1))
    await gotoReady(page, `/motoristas/interessados/${lead!.id}`)
    await expect(page.getByRole('link', { name: 'Ver motorista cadastrado' })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('gerente não vê os interessados', async ({ page }) => {
    await login(page, USERS.gerente)
    await page.goto('/motoristas/interessados')
    await expect(page).toHaveURL(/\/sem-permissao/)
    await gotoReady(page, '/motoristas')
    await expect(page.getByTestId('leads-link')).toHaveCount(0)
  })

  test('link inválido e anúncio pausado', async ({ page }) => {
    await page.goto(`/cadastro-motorista/${pausedCode}`)
    await expect(page.getByRole('heading', { name: 'Cadastro encerrado' })).toBeVisible()
    await page.goto('/cadastro-motorista/naoexiste99')
    await expect(page.getByRole('heading', { name: 'Link de cadastro inválido' })).toBeVisible()
  })
})
