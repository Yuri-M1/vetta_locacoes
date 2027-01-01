import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { adminClient, expectNoHorizontalOverflow, gotoReady, login, randomPlate, trackConsoleErrors, USERS } from './helpers'

/*
 * Anúncio do veículo (01/01/2027): condições da locação, arte gerada no navegador e pedido de
 * publicação no Instagram @rodatrampo, aprovado ou recusado no painel da plataforma.
 * O Instagram não está configurado nos testes: nada é publicado de verdade.
 */

// Foto do veículo: por padrão o arquivo de teste; E2E_LISTING_PHOTO permite conferir a arte com uma foto real.
const PHOTO = process.env.E2E_LISTING_PHOTO ?? path.join(__dirname, 'fixtures', 'foto-teste.jpg')
const created = { vehicles: [] as string[], paths: [] as string[] }
let vehicleId = ''
let model = ''

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  const admin = adminClient()
  const plate = randomPlate()
  model = `Dolphin ${plate.slice(-4)}`
  const { data, error } = await admin.from('vehicles')
    .insert({ brand: 'BYD', model, version: 'GS', manufacture_year: 2024, model_year: 2025, color: 'Cinza', plate, fuel: 'eletrico', odometer_km: 1000 })
    .select('id').single()
  if (error) throw error
  vehicleId = data.id
  created.vehicles.push(vehicleId)
  const bytes = readFileSync(PHOTO)
  const photoPath = `${vehicleId}/photos/frontal/${randomUUID()}.jpg`
  const up = await admin.storage.from('vehicles').upload(photoPath, bytes, { contentType: 'image/jpeg' })
  if (up.error) throw up.error
  created.paths.push(photoPath)
  const { error: photoError } = await admin.from('vehicle_photos').insert({
    vehicle_id: vehicleId, kind: 'frontal', storage_path: photoPath, mime_type: 'image/jpeg', size_bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  })
  if (photoError) throw photoError
})

test.afterAll(async () => {
  const admin = adminClient()
  if (!created.vehicles.length) return
  const { data: posts } = await admin.from('listing_posts').select('image_path').in('vehicle_id', created.vehicles)
  const paths = [...created.paths, ...(posts ?? []).map((p) => p.image_path)]
  await admin.from('listing_posts').delete().in('vehicle_id', created.vehicles)
  await admin.from('vehicle_listings').delete().in('vehicle_id', created.vehicles)
  await admin.from('vehicle_photos').delete().in('vehicle_id', created.vehicles)
  if (paths.length) await admin.storage.from('vehicles').remove(paths)
  await admin.from('vehicles').delete().in('id', created.vehicles)
})

async function openTab(page: Page) {
  await gotoReady(page, `/veiculos/${vehicleId}?aba=anuncio`)
  await expect(page.getByRole('heading', { name: 'Condições da locação' })).toBeVisible()
}

test.describe('anúncio do veículo', () => {
  test('gerente cadastra as condições, vê a arte e pede a publicação', async ({ page }, info) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    await login(page, USERS.gerente)
    await openTab(page)

    if (info.project.name === 'celular-360') {
      await expectNoHorizontalOverflow(page)
      return // o fluxo completo roda no desktop; no celular conferimos o layout
    }

    await page.getByLabel('Valor semanal (R$)').fill('159000')
    await page.getByLabel('Caução (R$)').fill('400000')
    await page.getByLabel('Caução dividido em até').selectOption('3')
    await page.getByLabel('Manutenção paga pelo').selectOption('locador')
    await page.getByLabel('Seguro pago pelo').selectOption('dividido')
    await page.getByLabel('Observações para a legenda').fill('Km livre.')
    await expect(page.getByRole('button', { name: 'Publicar no @rodatrampo' })).toBeDisabled()
    await page.getByRole('button', { name: 'Salvar anúncio' }).click()
    await expect(page.getByText('Anúncio criado.')).toBeVisible()

    const { data: listing } = await adminClient().from('vehicle_listings').select('weekly_price, deposit_installment_amount, insurance_by').eq('vehicle_id', vehicleId).single()
    expect(listing).toEqual({ weekly_price: 1590, deposit_installment_amount: 1333.33, insurance_by: 'dividido' })

    // A arte foi desenhada (não está só com a cor de fundo).
    const canvas = page.getByTestId('listing-canvas')
    const publish = page.getByRole('button', { name: 'Publicar no @rodatrampo' })
    await expect(publish).toBeEnabled()
    const colors = await canvas.evaluate((el: HTMLCanvasElement) => {
      const d = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data
      const set = new Set<number>()
      for (let i = 0; i < d.length; i += 4 * 997) set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2])
      return set.size
    })
    expect(colors).toBeGreaterThan(20)
    await canvas.screenshot({ path: info.outputPath('arte-anuncio.png') })

    await publish.click()
    await expect(page.getByText(/Pedido enviado/)).toBeVisible()
    await expect(page.getByTestId('listing-post').first()).toContainText('Aguardando aprovação')
    await expect(publish).toBeDisabled()

    const { data: post } = await adminClient().from('listing_posts').select('status, caption, image_path').eq('vehicle_id', vehicleId).single()
    expect(post?.status).toBe('pendente')
    expect(post?.caption).toContain(`BYD ${model} GS 2024/2025`)
    expect(post?.caption).toContain('Caução: R$ 4.000 (em até 3x de R$ 1.333,33)')
    const { data: art } = await adminClient().storage.from('vehicles').download(post!.image_path)
    expect(art?.type).toBe('image/jpeg')
    expect(errors).toEqual([])
  })

  test('plataforma vê o pedido e recusa com motivo', async ({ page }, info) => {
    test.skip(info.project.name === 'celular-360', 'fluxo completo só no desktop')
    const errors = trackConsoleErrors(page)
    await login(page, USERS.plataforma)
    await gotoReady(page, '/admin/anuncios')
    await expect(page.getByRole('link', { name: /Anúncios/ })).toContainText(/\d/)
    const card = page.getByTestId('listing-review').filter({ hasText: model })
    await expect(card).toContainText('R$ 1.590')
    await expect(card).toContainText('R$ 4.000 em 3x')
    // Sem Instagram configurado no ambiente de teste, a publicação fica desabilitada.
    await expect(page.getByText('Instagram não configurado')).toBeVisible()
    await expect(card.getByRole('button', { name: 'Aprovar e publicar' })).toBeDisabled()
    await card.getByRole('button', { name: 'Recusar' }).click()
    await page.getByLabel('Motivo').fill('Foto escura, envie outra.')
    await page.getByRole('dialog').getByRole('button', { name: 'Recusar' }).click()
    await expect(page.getByText(/Pedido recusado/)).toBeVisible()
    await expect(page.getByTestId('listing-review').filter({ hasText: model })).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('locadora vê o motivo; operador só visualiza', async ({ page }, info) => {
    test.skip(info.project.name === 'celular-360', 'fluxo completo só no desktop')
    await login(page, USERS.gerente)
    await openTab(page)
    await expect(page.getByTestId('listing-post').first()).toContainText('Recusada')
    await expect(page.getByTestId('listing-post').first()).toContainText('Foto escura, envie outra.')
    await expect(page.getByRole('button', { name: 'Publicar no @rodatrampo' })).toBeEnabled()

    await page.context().clearCookies()
    await login(page, USERS.operador)
    await openTab(page)
    await expect(page.getByLabel('Valor semanal (R$)')).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Salvar anúncio' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Publicar no @rodatrampo' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Baixar imagem' })).toBeEnabled()
  })
})
