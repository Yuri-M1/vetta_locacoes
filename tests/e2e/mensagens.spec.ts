import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'
import {
  adminClient, dayBR, E2E_WHATSAPP_APP_SECRET, E2E_WHATSAPP_VERIFY_TOKEN, gotoReady, login, randomCpf, randomDigits, trackConsoleErrors, USERS,
} from './helpers'

const created = { drivers: [] as string[], templates: [] as string[] }

async function createDriver(name: string) {
  const phone = `+55619${randomDigits(8)}`
  const { data, error } = await adminClient()
    .from('drivers')
    .insert({
      full_name: name, cpf: randomCpf(), birth_date: '1990-01-01', mobile_phone: phone, whatsapp: phone, marital_status: 'solteiro',
      rg: randomDigits(9), rg_issuer: 'SSP/DF', address_zip: '70040010', address_street: 'Rua de Teste', address_number: '10',
      address_district: 'Centro', address_city: 'Brasília', address_state: 'DF',
      cnh_number: `9${randomDigits(10)}`, cnh_category: 'B', cnh_expiry_date: dayBR(400), status: 'ativo',
    })
    .select('id')
    .single()
  if (error) throw error
  created.drivers.push(data.id)
  return { id: data.id, phone }
}

test.afterAll(async () => {
  const admin = adminClient()
  if (created.drivers.length) await admin.from('messages').delete().in('driver_id', created.drivers)
  if (created.templates.length) {
    const { data: dispatches } = await admin.from('message_dispatches').select('id').in('template_id', created.templates)
    const ids = (dispatches ?? []).map((d) => d.id)
    if (ids.length) {
      await admin.from('messages').delete().in('dispatch_id', ids)
      await admin.from('message_dispatches').delete().in('id', ids)
    }
    await admin.from('message_templates').delete().in('id', created.templates)
  }
  if (created.drivers.length) await admin.from('drivers').delete().in('id', created.drivers)
})

/** Corpo do webhook no formato da Meta, assinado com o App Secret de teste. */
function signedWebhook(from: string, id: string, text: string) {
  const body = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: 'waba-e2e', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp',
      metadata: { phone_number_id: 'e2e' },
      contacts: [{ wa_id: from, profile: { name: 'Teste' } }],
      messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }],
    } }] }],
  })
  const signature = `sha256=${createHmac('sha256', E2E_WHATSAPP_APP_SECRET).update(body).digest('hex')}`
  return { body, signature }
}

test.describe('mensagens', () => {
  test('administrador cadastra modelo, programa disparo semanal e cancela', async ({ page }) => {
    test.setTimeout(90_000)
    const errors = trackConsoleErrors(page)
    const suffix = randomDigits(6)
    const label = `Lembrete E2E ${suffix}`
    const name = `Motorista Mensagem ${suffix}`
    await createDriver(name)

    await login(page, USERS.admin)
    await gotoReady(page, '/mensagens/modelos/novo')
    await page.getByLabel(/^Nome para a equipe/).fill(label)
    await page.getByLabel(/^Nome do modelo na Meta/).fill(`lembrete_e2e_${suffix}`)
    await page.getByLabel(/^Texto do modelo/).fill('Olá, {{1}}! {{2}}')
    await page.getByLabel('{{1}}', { exact: true }).selectOption('motorista.primeiro_nome')
    await page.getByLabel('{{2}}', { exact: true }).selectOption('livre')
    await expect(page.getByText('Olá, Ana! [texto 2]')).toBeVisible()
    await page.getByRole('button', { name: 'Salvar modelo' }).click()
    await expect(page).toHaveURL(/\/mensagens\/modelos$/)
    await expect(page.getByText(label)).toBeVisible()
    const { data: tpl } = await adminClient().from('message_templates').select('id').eq('label', label).single()
    created.templates.push(tpl!.id)

    // Sem WhatsApp configurado: "Enviar agora" desativado, só programar (nada é simulado)
    await gotoReady(page, '/mensagens')
    await expect(page.getByRole('radio', { name: /Enviar agora/ })).toBeDisabled()
    await page.getByLabel(/^Modelo aprovado/).selectOption({ label })
    await expect(page.getByLabel(/^Título do disparo/)).toHaveValue(label)
    await page.getByLabel(/^Texto da variável \{\{2\}\}/).fill('Sua parcela vence amanhã.')
    await expect(page.getByText('Olá, Ana! Sua parcela vence amanhã.')).toBeVisible()
    await page.getByPlaceholder('Buscar pelo nome').fill(name)
    await page.getByRole('checkbox', { name: new RegExp(name) }).check()
    await page.getByLabel(/^Primeiro envio/).fill('2099-03-10T09:00')
    await page.getByLabel('Repetir', { exact: true }).selectOption('semanal')
    await page.getByLabel(/^Repetir até/).fill('2099-06-30')
    await page.getByRole('button', { name: 'Programar envio' }).click()

    await expect(page).toHaveURL(/\/mensagens\/programadas$/)
    const item = page.getByRole('listitem').filter({ hasText: label })
    await expect(item.getByText('Ativa', { exact: true })).toBeVisible()
    await expect(item.getByText(/Toda semana até 30\/06\/2099/)).toBeVisible()
    await expect(item.getByText('10/03/2099 às 09:00')).toBeVisible()

    await item.getByRole('button', { name: 'Cancelar' }).click()
    await page.getByRole('dialog', { name: 'Cancelar disparo' }).getByRole('button', { name: 'Cancelar disparo' }).click()
    await expect(page.getByText('Disparo cancelado.')).toBeVisible()
    await expect(item.getByText('Cancelada', { exact: true })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('operador envia só para um motorista e não vê os modelos', async ({ page }) => {
    await login(page, USERS.operador)
    await gotoReady(page, '/mensagens')
    await expect(page.getByRole('navigation', { name: 'Seções de mensagens' }).getByRole('link', { name: 'Modelos' })).toHaveCount(0)
    await expect(page.getByLabel(/^Enviar para/)).toHaveCount(0)
    await page.goto('/mensagens/modelos')
    await expect(page).toHaveURL(/\/sem-permissao/)
  })

  test('webhook: verificação, assinatura obrigatória e resposta do motorista na conversa', async ({ page, request }) => {
    const verify = await request.get(`/integracoes/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${E2E_WHATSAPP_VERIFY_TOKEN}&hub.challenge=12345`)
    expect(verify.status()).toBe(200)
    expect(await verify.text()).toBe('12345')
    expect((await request.get('/integracoes/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1')).status()).toBe(403)

    const name = `Motorista Resposta ${randomDigits(6)}`
    const driver = await createDriver(name)
    const from = driver.phone.replace(/\D/g, '')
    const hello = signedWebhook(from, `wamid.e2e.${randomDigits(10)}`, 'Bom dia, já fiz o Pix.')

    const unsigned = await request.post('/integracoes/whatsapp/webhook', { data: hello.body, headers: { 'Content-Type': 'application/json' } })
    expect(unsigned.status()).toBe(401)
    const ok = await request.post('/integracoes/whatsapp/webhook', {
      data: hello.body, headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': hello.signature },
    })
    expect(ok.status()).toBe(200)
    // Repetição da Meta (mesmo id) não duplica
    await request.post('/integracoes/whatsapp/webhook', { data: hello.body, headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': hello.signature } })

    // Processador da fila exige o segredo do agendador
    expect((await request.post('/integracoes/mensagens/processar')).status()).not.toBe(200)

    await login(page, USERS.admin)
    await gotoReady(page, `/motoristas/${driver.id}?aba=mensagens`)
    await expect(page.getByText('Bom dia, já fiz o Pix.')).toHaveCount(1)
    await expect(page.getByText('Janela de 24 horas aberta: pode responder com texto livre.')).toBeVisible()
    await expect(page.getByRole('switch', { name: 'Aceita receber mensagens da empresa' })).toBeChecked()

    // SAIR registra o pedido para não receber mensagens
    const stop = signedWebhook(from, `wamid.e2e.${randomDigits(10)}`, 'SAIR')
    await request.post('/integracoes/whatsapp/webhook', { data: stop.body, headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': stop.signature } })
    await page.reload()
    await expect(page.getByRole('switch', { name: 'Aceita receber mensagens da empresa' })).not.toBeChecked()
    await expect(page.getByText(/Pediu para não receber mensagens em/)).toBeVisible()
  })
})
