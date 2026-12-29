import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const rpc = vi.fn()
const from = vi.fn()
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc, from }) }))
const userRpc = vi.fn()
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: userRpc }) }))
vi.mock('@/lib/auth/session', () => ({ requirePermission: vi.fn(async () => ({ id: 'u1', role: 'gerente', email: 'g@teste.local' })) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { AsaasClient, asaasConfigFor, asaasEnvironmentOf, ASAAS_PRODUCTION_URL, ASAAS_SANDBOX_URL } from '@/lib/integrations/asaas'
import { asaasMobile, resolveAsaasPix, tenantWebhookPath, TENANT_WEBHOOK_EVENTS } from '@/modules/asaas/service'
import { asaasConnectSchema } from '@/schemas/asaas'
import { POST as tenantWebhookPOST } from '@/app/integracoes/asaas/locadoras/[tenant]/route'
import { generateReceivablePixAction } from '@/modules/asaas/actions'

const TENANT = '00000000-0000-4000-a000-000000000001'
const config = asaasConfigFor('$aact_hmlg_abc', 'sandbox')

function fakeFetch(...responses: [number, unknown][]) {
  const queue = [...responses]
  return vi.fn<typeof fetch>(async () => {
    const [status, body] = queue.shift() ?? [200, {}]
    return new Response(body === undefined ? '' : JSON.stringify(body), { status })
  })
}
const call = (f: ReturnType<typeof fakeFetch>, i = 0) => ({
  url: String(f.mock.calls[i][0]),
  method: f.mock.calls[i][1]?.method,
  body: f.mock.calls[i][1]?.body ? JSON.parse(String(f.mock.calls[i][1]?.body)) : undefined,
})

/** Consulta encadeável do supabase-js que, aguardada, devolve o resultado dado. */
function chain(result: { data: unknown; error: unknown }) {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'is', 'not', 'lt', 'order', 'limit', 'update', 'insert', 'upsert', 'maybeSingle', 'single']) q[m] = () => q
  q.then = (resolve: (v: unknown) => unknown) => resolve(result)
  return q
}

afterEach(() => {
  rpc.mockReset()
  from.mockReset()
  userRpc.mockReset()
})

describe('Asaas da locadora: chave e ambiente', () => {
  it('o ambiente vem do prefixo da chave; sem prefixo, vale o informado', () => {
    expect(asaasEnvironmentOf('$aact_prod_x', 'sandbox')).toBe('producao')
    expect(asaasEnvironmentOf('$aact_hmlg_x', 'producao')).toBe('sandbox')
    expect(asaasEnvironmentOf('antiga', 'sandbox')).toBe('sandbox')
    expect(asaasEnvironmentOf('antiga')).toBe('producao')
  })
  it('cada ambiente usa a sua URL', () => {
    expect(asaasConfigFor('k', 'producao').baseUrl).toBe(ASAAS_PRODUCTION_URL)
    expect(asaasConfigFor('k', 'sandbox').baseUrl).toBe(ASAAS_SANDBOX_URL)
  })
  it('o formulário aceita só a chave completa', () => {
    expect(asaasConnectSchema.safeParse({ api_key: '  $aact_prod_000000000000000000000000abcd  ' }).success).toBe(true)
    expect(asaasConnectSchema.safeParse({ api_key: 'aact_prod_000000000000000000000000abcd' }).success).toBe(false)
    expect(asaasConnectSchema.safeParse({ api_key: '$aact_curta' }).success).toBe(false)
    expect(asaasConnectSchema.safeParse({ api_key: '' }).success).toBe(false)
  })
  it('celular no formato do Asaas (sem +55); de fora do Brasil fica de fora', () => {
    expect(asaasMobile('+5561990000232')).toBe('61990000232')
    expect(asaasMobile('+351912345678')).toBeNull()
    expect(asaasMobile(null)).toBeNull()
  })
  it('webhook próprio por locadora, com os eventos de pagamento', () => {
    expect(tenantWebhookPath(TENANT)).toBe(`/integracoes/asaas/locadoras/${TENANT}`)
    expect(TENANT_WEBHOOK_EVENTS).toEqual(expect.arrayContaining(['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'PAYMENT_DELETED', 'PAYMENT_REFUNDED']))
  })
})

describe('Asaas da locadora: cliente da API', () => {
  it('cobrança só por Pix, com o valor exato e a referência da cobrança do sistema', async () => {
    const f = fakeFetch([200, { id: 'pay_1', status: 'PENDING' }])
    await new AsaasClient(config, f).createPixPayment({ customer: 'cus_1', value: 1102.33, dueDate: '2026-12-28', description: 'LOC-000001 · parcela nº 2', externalReference: 'c1' })
    const c = call(f)
    expect(c.url).toBe(`${ASAAS_SANDBOX_URL}/payments`)
    expect(c.method).toBe('POST')
    expect(c.body).toEqual({ customer: 'cus_1', billingType: 'PIX', value: 1102.33, dueDate: '2026-12-28', description: 'LOC-000001 · parcela nº 2', externalReference: 'c1' })
    expect(c.body).not.toHaveProperty('fine')
    expect(c.body).not.toHaveProperty('interest')
  })
  it('alterar valor/vencimento usa POST /payments/{id}', async () => {
    const f = fakeFetch([200, { id: 'pay_1' }])
    await new AsaasClient(config, f).updatePayment('pay_1', { value: 1000, dueDate: '2026-12-30' })
    expect(call(f)).toMatchObject({ url: `${ASAAS_SANDBOX_URL}/payments/pay_1`, method: 'POST', body: { billingType: 'PIX', value: 1000, dueDate: '2026-12-30' } })
  })
  it('lê o Pix copia e cola da cobrança', async () => {
    const f = fakeFetch([200, { payload: '000201...', expirationDate: '2027-12-28 23:59:59' }])
    expect(await new AsaasClient(config, f).pixQrCode('pay_1')).toMatchObject({ payload: '000201...' })
    expect(call(f)).toMatchObject({ url: `${ASAAS_SANDBOX_URL}/payments/pay_1/pixQrCode`, method: 'GET' })
  })
  it('cliente sem notificações do Asaas (o aviso é o WhatsApp do sistema)', async () => {
    const f = fakeFetch([200, { id: 'cus_1' }])
    await new AsaasClient(config, f).createQuietCustomer({ name: 'Rita', cpfCnpj: '24681357928', mobilePhone: '61990000232', externalReference: 'd1' })
    expect(call(f).body).toEqual({ name: 'Rita', cpfCnpj: '24681357928', mobilePhone: '61990000232', externalReference: 'd1', notificationDisabled: true })
  })
  it('webhook cadastrado com token, envio sequencial e os eventos pedidos', async () => {
    const f = fakeFetch([200, { id: 'wh_1' }])
    await new AsaasClient(config, f).createWebhook({ name: 'Rodatrampo', url: 'https://rodatrampo.com/x', email: null, authToken: 't'.repeat(64), events: ['PAYMENT_RECEIVED'] })
    const c = call(f)
    expect(c.url).toBe(`${ASAAS_SANDBOX_URL}/webhooks`)
    expect(c.body).toMatchObject({ url: 'https://rodatrampo.com/x', enabled: true, authToken: 't'.repeat(64), sendType: 'SEQUENTIALLY', events: ['PAYMENT_RECEIVED'] })
    expect(c.body).not.toHaveProperty('email')
  })
  it('conta as chaves Pix ativas', async () => {
    const f = fakeFetch([200, { data: [{ status: 'ACTIVE' }, { status: 'ACTIVE' }] }])
    expect(await new AsaasClient(config, f).activePixKeys()).toBe(2)
    expect(call(f).url).toContain('/pix/addressKeys?status=ACTIVE')
  })
})

describe('Asaas da locadora: webhook', () => {
  const token = 'a'.repeat(64)
  const hash = createHash('sha256').update(token).digest('hex')
  const post = (tenant: string, headers: Record<string, string>, body: unknown) =>
    tenantWebhookPOST(new Request(`https://rodatrampo.com/integracoes/asaas/locadoras/${tenant}`, { method: 'POST', headers, body: JSON.stringify(body) }), {
      params: Promise.resolve({ tenant }),
    } as never)
  const event = { id: 'evt_1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', value: 1000, paymentDate: '2026-12-28' } }

  it('locadora inválida → 404; sem token → 401', async () => {
    expect((await post('nao-e-uuid', { 'asaas-access-token': token }, event)).status).toBe(404)
    expect((await post(TENANT, {}, event)).status).toBe(401)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('token errado → 401, sem tocar nas parcelas', async () => {
    rpc.mockResolvedValueOnce({ data: [{ webhook_token_hash: hash, active: true }], error: null })
    expect((await post(TENANT, { 'asaas-access-token': 'b'.repeat(64) }, event)).status).toBe(401)
    expect(rpc).toHaveBeenCalledTimes(1)
  })
  it('integração desligada (sem hash) → 401', async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null })
    expect((await post(TENANT, { 'asaas-access-token': token }, event)).status).toBe(401)
  })
  it('token certo → baixa pelo banco, com a locadora da URL', async () => {
    rpc.mockResolvedValueOnce({ data: [{ webhook_token_hash: hash, active: true }], error: null })
    rpc.mockResolvedValueOnce({ data: 'paga', error: null })
    const res = await post(TENANT, { 'asaas-access-token': token }, event)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true, outcome: 'paga' })
    expect(rpc).toHaveBeenLastCalledWith('asaas_charge_webhook', { p_tenant: TENANT, p_event_id: 'evt_1', p_event: 'PAYMENT_RECEIVED', p_payment: event.payment })
  })
  it('erro do banco → 500 (o Asaas reenvia)', async () => {
    rpc.mockResolvedValueOnce({ data: [{ webhook_token_hash: hash, active: true }], error: null })
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'XX000', message: 'falhou' } })
    expect((await post(TENANT, { 'asaas-access-token': token }, event)).status).toBe(500)
  })
})

describe('Asaas da locadora: Pix na mensagem', () => {
  const pixRow = { message_id: 'm1', tenant_id: TENANT, receivable_id: 'r1', amount: 1000, charge_due: '2026-12-28', due_date: '2026-12-28' }

  it('integração desligada: volta o Pix estático e a mensagem segue', async () => {
    from.mockReturnValueOnce(chain({ data: [pixRow], error: null }))
    rpc.mockImplementation(async (fn: string) =>
      fn === 'asaas_tenant_credentials' ? { data: [{ active: false, api_key: null }], error: null } : { data: true, error: null })
    const queue: { id: string; params: unknown; failure?: string }[] = [{ id: 'm1', params: { a: 1 } }]
    await resolveAsaasPix({ rpc, from } as never, queue)
    expect(rpc).toHaveBeenCalledWith('messaging_pix_fallback', { p_message: 'm1', p_note: expect.stringContaining('desligada') })
    expect(queue[0].failure).toBeUndefined()
    expect(queue[0].params).toEqual({ a: 1 })
  })
  it('sem Pix estático, a mensagem falha com o motivo (nunca sai sem o código)', async () => {
    from.mockReturnValueOnce(chain({ data: [pixRow], error: null }))
    rpc.mockImplementation(async (fn: string) =>
      fn === 'asaas_tenant_credentials' ? { data: [], error: null } : { data: false, error: null })
    const queue: { id: string; params: unknown; failure?: string }[] = [{ id: 'm1', params: {} }]
    await resolveAsaasPix({ rpc, from } as never, queue)
    expect(queue[0].failure).toMatch(/Pix do Asaas indisponível.*chave Pix própria/)
  })
  it('mensagens sem Pix do Asaas não consultam nada', async () => {
    await resolveAsaasPix({ rpc, from } as never, [])
    expect(from).not.toHaveBeenCalled()
  })
})

describe('Asaas da locadora: botão "Gerar Pix do Asaas" da parcela', () => {
  const RECEIVABLE = '00000000-0000-4000-a000-0000000000f1'
  const quote = { tenant_id: TENANT, amount: 1102.33, charge_due: '2099-01-10' }
  const active = { data: [{ active: true, api_key: '$aact_hmlg_abc', environment: 'sandbox' }], error: null }

  it('parcela inválida é recusada sem consultar nada', async () => {
    expect(await generateReceivablePixAction('x')).toEqual({ ok: false, error: 'Parcela inválida.' })
    expect(userRpc).not.toHaveBeenCalled()
  })
  it('o valor vem do banco, com a permissão do usuário; recusa do banco aparece na tela', async () => {
    userRpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'A parcela não está em aberto.' } })
    expect(await generateReceivablePixAction(RECEIVABLE)).toEqual({ ok: false, error: 'A parcela não está em aberto.' })
    expect(userRpc).toHaveBeenCalledWith('receivable_asaas_quote', { p_receivable: RECEIVABLE })
  })
  it('integração desligada no servidor: avisa para conectar', async () => {
    userRpc.mockResolvedValueOnce({ data: [quote], error: null })
    rpc.mockResolvedValueOnce({ data: [], error: null })
    const r = await generateReceivablePixAction(RECEIVABLE)
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('Conecte o Asaas') })
  })
  it('cobrança pendente com o mesmo valor: devolve o Pix dela sem chamar o Asaas', async () => {
    userRpc.mockResolvedValueOnce({ data: [quote], error: null })
    rpc.mockResolvedValueOnce(active)
    from
      .mockReturnValueOnce(chain({ data: { id: 'c1', environment: 'sandbox', external_id: 'pay_1', value: 1102.33, due_date: '2099-01-10', pix_payload: '000201abc', pix_expires_at: null }, error: null }))
      .mockReturnValueOnce(chain({ data: { value: 1102.33, due_date: '2099-01-10', invoice_url: 'https://sandbox.asaas.com/i/pay1', pix_expires_at: null }, error: null }))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const r = await generateReceivablePixAction(RECEIVABLE)
    expect(r).toMatchObject({ ok: true, data: { payload: '000201abc', value: 1102.33, dueDate: '2099-01-10', invoiceUrl: 'https://sandbox.asaas.com/i/pay1' } })
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
})
