import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const rpc = vi.fn()
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }))

import { AsaasClient, AsaasError, asaasConfig, asaasProblem, safeEqual, ASAAS_PRODUCTION_URL, ASAAS_SANDBOX_URL } from '@/lib/integrations/asaas'
import { parseAsaasWebhook } from '@/modules/billing/webhook'
import { asaasMobile, billingCustomerSchema } from '@/schemas/billing'
import { chargeDescription } from '@/modules/billing/service'
import { POST as webhookPOST } from '@/app/integracoes/asaas/webhook/route'
import { POST as cronPOST } from '@/app/integracoes/asaas/cobrancas/route'

const config = { apiKey: '$aact_hmlg_abc', baseUrl: ASAAS_SANDBOX_URL, environment: 'sandbox' as const }
function fakeFetch(...responses: [number, unknown][]) {
  const queue = [...responses]
  return vi.fn<typeof fetch>(async () => {
    const [status, body] = queue.shift() ?? [200, {}]
    return new Response(body === undefined ? '' : JSON.stringify(body), { status })
  })
}
const call = (f: ReturnType<typeof fakeFetch>, i = 0) => ({
  url: String(f.mock.calls[i][0]),
  init: f.mock.calls[i][1] as RequestInit & { headers: Record<string, string> },
  body: f.mock.calls[i][1]?.body ? JSON.parse(String(f.mock.calls[i][1]?.body)) : undefined,
})

afterEach(() => {
  vi.unstubAllEnvs()
  rpc.mockReset()
})

describe('Asaas: configuração', () => {
  it('sem chave não há integração (nunca simula)', () => {
    vi.stubEnv('ASAAS_API_KEY', '')
    expect(asaasConfig()).toBeNull()
  })
  it('o ambiente vem do prefixo da chave, não da variável', () => {
    vi.stubEnv('ASAAS_ENV', 'sandbox')
    vi.stubEnv('ASAAS_API_KEY', '$aact_prod_xyz')
    expect(asaasConfig()).toMatchObject({ environment: 'producao', baseUrl: ASAAS_PRODUCTION_URL })
    vi.stubEnv('ASAAS_ENV', 'producao')
    vi.stubEnv('ASAAS_API_KEY', '$aact_hmlg_xyz')
    expect(asaasConfig()).toMatchObject({ environment: 'sandbox', baseUrl: ASAAS_SANDBOX_URL })
  })
  it('chave sem prefixo: sandbox, a menos que ASAAS_ENV diga produção', () => {
    vi.stubEnv('ASAAS_API_KEY', 'chave-antiga')
    expect(asaasConfig()?.environment).toBe('sandbox')
    vi.stubEnv('ASAAS_ENV', 'producao')
    expect(asaasConfig()?.environment).toBe('producao')
  })
  it('compara segredos em tempo constante', () => {
    expect(safeEqual('abc', 'abc')).toBe(true)
    expect(safeEqual('abd', 'abc')).toBe(false)
    expect(safeEqual(null, 'abc')).toBe(false)
    expect(safeEqual('ab', 'abc')).toBe(false)
  })
})

describe('Asaas: cliente da API', () => {
  it('envia access_token e User-Agent', async () => {
    const f = fakeFetch([200, { data: [] }])
    await new AsaasClient(config, f).findPaymentByReference('ref-1')
    const { url, init } = call(f)
    expect(url).toBe(`${ASAAS_SANDBOX_URL}/payments?externalReference=ref-1&limit=10`)
    expect(init.headers.access_token).toBe('$aact_hmlg_abc')
    expect(init.headers['User-Agent']).toMatch(/^Rodatrampo\//)
  })
  it('cria o cliente quando não existe e atualiza quando já existe', async () => {
    const input = { name: 'Locadora X', cpfCnpj: '11222333000181', email: 'a@b.com', mobilePhone: '11987654321', externalReference: 't-1' }
    const create = fakeFetch([200, { data: [] }], [200, { id: 'cus_1' }])
    await expect(new AsaasClient(config, create).upsertCustomer(input)).resolves.toEqual({ id: 'cus_1' })
    expect(call(create, 1)).toMatchObject({ url: `${ASAAS_SANDBOX_URL}/customers`, init: { method: 'POST' } })
    expect(call(create, 1).body).toMatchObject({ cpfCnpj: '11222333000181', externalReference: 't-1', notificationDisabled: false })

    const update = fakeFetch([200, { data: [{ id: 'cus_9' }] }], [200, { id: 'cus_9' }])
    await new AsaasClient(config, update).upsertCustomer(input)
    expect(call(update, 1)).toMatchObject({ url: `${ASAAS_SANDBOX_URL}/customers/cus_9`, init: { method: 'PUT' } })
  })
  it('cobrança avulsa com forma de pagamento à escolha do cliente', async () => {
    const f = fakeFetch([200, { id: 'pay_1', invoiceUrl: 'https://sandbox.asaas.com/i/1' }])
    await new AsaasClient(config, f).createPayment({ customer: 'cus_1', value: 59.8, dueDate: '2027-01-10', description: 'x'.repeat(600), externalReference: 'c-1' })
    const { body } = call(f)
    expect(body).toMatchObject({ customer: 'cus_1', billingType: 'UNDEFINED', value: 59.8, dueDate: '2027-01-10', externalReference: 'c-1' })
    expect(body.description).toHaveLength(500)
  })
  it('erro de validação é definitivo; 5xx e falha de rede são incertos', async () => {
    const bad = new AsaasClient(config, fakeFetch([400, { errors: [{ description: 'CPF/CNPJ inválido.' }] }]))
    await expect(bad.createPayment({ customer: 'c', value: 1, dueDate: '2027-01-01', description: 'd', externalReference: 'r' }))
      .rejects.toMatchObject({ message: 'CPF/CNPJ inválido.', status: 400, uncertain: false })
    const down = new AsaasClient(config, fakeFetch([502, undefined]))
    await expect(down.createPayment({ customer: 'c', value: 1, dueDate: '2027-01-01', description: 'd', externalReference: 'r' }))
      .rejects.toMatchObject({ status: 502, uncertain: true })
    const offline = new AsaasClient(config, vi.fn<typeof fetch>(async () => { throw new TypeError('fetch failed') }))
    await expect(offline.createPayment({ customer: 'c', value: 1, dueDate: '2027-01-01', description: 'd', externalReference: 'r' }))
      .rejects.toBeInstanceOf(AsaasError)
  })
  it('chave inválida não vaza detalhes', () => {
    expect(asaasProblem(401, { errors: [{ description: 'invalid_environment' }] })).toBe('Chave do Asaas inválida ou de outro ambiente.')
  })
})

describe('Asaas: dados de cobrança', () => {
  const base = { name: 'Locadora X', email: 'A@B.COM', mobile: '' }
  it('aceita CPF ou CNPJ válidos (inclusive formatados) e normaliza', () => {
    expect(billingCustomerSchema.parse({ ...base, document: '529.982.247-25' })).toMatchObject({ document: '52998224725', email: 'a@b.com', mobile: null })
    expect(billingCustomerSchema.parse({ ...base, document: '11.222.333/0001-81' }).document).toBe('11222333000181')
  })
  it('recusa documento inválido', () => {
    expect(billingCustomerSchema.safeParse({ ...base, document: '111.111.111-11' }).success).toBe(false)
    expect(billingCustomerSchema.safeParse({ ...base, document: '123' }).success).toBe(false)
  })
  it('celular vai para o Asaas sem o +55; estrangeiro não vai', () => {
    const d = billingCustomerSchema.parse({ ...base, document: '52998224725', mobile: '(11) 98765-4321' })
    expect(asaasMobile(d.mobile)).toBe('11987654321')
    expect(asaasMobile('+351912345678')).toBeNull()
  })
  it('descrição da fatura em pt-BR', () => {
    expect(chargeDescription({ tenant_name: 'Locadora X', vehicles: 2, price_per_vehicle: 29.9, due_date: '2027-01-10' }))
      .toMatch(/^Rodatrampo — mensalidade de Locadora X: 2 veículo\(s\) × R\$\s29,90\. Vencimento 10\/01\/2027\.$/)
  })
})

describe('Asaas: webhook', () => {
  const TOKEN = 'w'.repeat(40)
  const req = (body: unknown, token?: string) => new Request('https://rodatrampo.com/integracoes/asaas/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'asaas-access-token': token } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  const event = { id: 'evt_1', event: 'PAYMENT_RECEIVED', dateCreated: '2027-01-10 10:00:00', payment: { id: 'pay_1', value: 59.8, novoCampo: true } }

  it('parser aceita campos novos e exige id e evento', () => {
    expect(parseAsaasWebhook(event)).toMatchObject({ id: 'evt_1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', novoCampo: true } })
    expect(parseAsaasWebhook({ event: 'PAYMENT_RECEIVED' })).toBeNull()
    expect(parseAsaasWebhook({ id: 'evt_2', event: 'SUBSCRIPTION_DELETED', subscription: {} })).toMatchObject({ payment: null })
  })
  it('sem token configurado: 503, sem processar', async () => {
    vi.stubEnv('ASAAS_WEBHOOK_TOKEN', '')
    expect((await webhookPOST(req(event, TOKEN))).status).toBe(503)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('token errado ou ausente: 401', async () => {
    vi.stubEnv('ASAAS_WEBHOOK_TOKEN', TOKEN)
    expect((await webhookPOST(req(event))).status).toBe(401)
    expect((await webhookPOST(req(event, 'x'.repeat(40)))).status).toBe(401)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('evento válido vai para o banco; erro do banco devolve 500 para o Asaas reenviar', async () => {
    vi.stubEnv('ASAAS_WEBHOOK_TOKEN', TOKEN)
    rpc.mockResolvedValueOnce({ data: 'pago', error: null })
    const ok = await webhookPOST(req(event, TOKEN))
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ received: true, outcome: 'pago' })
    expect(rpc).toHaveBeenCalledWith('platform_billing_webhook', { p_event_id: 'evt_1', p_event: 'PAYMENT_RECEIVED', p_payment: event.payment })

    rpc.mockResolvedValueOnce({ data: null, error: { code: '57014', message: 'timeout' } })
    expect((await webhookPOST(req(event, TOKEN))).status).toBe(500)
  })
  it('JSON inválido: 400; evento que não é de cobrança: 200 sem processar', async () => {
    vi.stubEnv('ASAAS_WEBHOOK_TOKEN', TOKEN)
    expect((await webhookPOST(req('{x', TOKEN))).status).toBe(400)
    expect((await webhookPOST(req({ id: 'evt_3', event: 'TRANSFER_DONE', transfer: {} }, TOKEN))).status).toBe(200)
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('Asaas: gerador de cobranças (agendador)', () => {
  const req = (secret?: string) => new Request('https://rodatrampo.com/integracoes/asaas/cobrancas', {
    method: 'POST', headers: secret ? { 'x-vetta-cron': secret } : {},
  })
  it('exige o segredo do agendador', async () => {
    vi.stubEnv('BILLING_CRON_SECRET', '')
    vi.stubEnv('MESSAGING_CRON_SECRET', '')
    expect((await cronPOST(req('s'.repeat(40)))).status).toBe(503)
    vi.stubEnv('BILLING_CRON_SECRET', 's'.repeat(40))
    expect((await cronPOST(req())).status).toBe(401)
    expect((await cronPOST(req('t'.repeat(40)))).status).toBe(401)
  })
  it('sem chave do Asaas: 503 e nenhuma cobrança', async () => {
    vi.stubEnv('BILLING_CRON_SECRET', 's'.repeat(40))
    vi.stubEnv('ASAAS_API_KEY', '')
    const r = await cronPOST(req('s'.repeat(40)))
    expect(r.status).toBe(503)
    expect(await r.json()).toMatchObject({ configured: false, issued: 0 })
    expect(rpc).not.toHaveBeenCalled()
  })
})
