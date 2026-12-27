import { describe, expect, it, vi } from 'vitest'
import { manualEmailPayload, sendManualEmail } from '@/lib/integrations/trial-manual-email'

const config = { apiKey: 'test-only-key', from: 'Roda Trampo <boasvindas@example.com>' }
const pdf = new Uint8Array([37, 80, 68, 70])

describe('entrega do manual após o cadastro', () => {
  it('anexa o PDF apenas ao e-mail informado, sem URL pública', () => {
    const payload = manualEmailPayload(config.from, 'lead@example.com', pdf)
    expect(payload.to).toEqual(['lead@example.com'])
    expect(payload.attachments).toEqual([{ filename: 'Manual_do_Pequeno_Locador_Roda_Trampo.pdf', content: 'JVBERg==' }])
    expect(payload.html).toContain('https://rodatrampo.com/login')
    expect(payload.html).not.toContain('trial-materials')
  })
  it('usa a mesma chave de idempotência para a locadora e registra a aceitação', async () => {
    const request = vi.fn(async () => new Response(JSON.stringify({ id: 'mail-id' }), { status: 200 }))
    const result = await sendManualEmail(config, 'tenant-id', 'lead@example.com', pdf, request)
    expect(result).toEqual({ ok: true, id: 'mail-id' })
    expect(request).toHaveBeenCalledWith('https://api.resend.com/emails', expect.objectContaining({
      headers: expect.objectContaining({ 'Idempotency-Key': 'trial-manual-v1/tenant-id' }),
    }))
  })
  it('permite retry em 429 e falha de rede, sem expor o corpo do provedor', async () => {
    const rateLimit = vi.fn(async () => new Response('não registrar', { status: 429 }))
    expect(await sendManualEmail(config, 'tenant', 'lead@example.com', pdf, rateLimit))
      .toEqual({ ok: false, code: 'resend_http_429', retry: true })
    const network = vi.fn(async () => { throw new Error('não registrar') })
    expect(await sendManualEmail(config, 'tenant', 'lead@example.com', pdf, network))
      .toEqual({ ok: false, code: 'resend_network', retry: true })
    const bad = vi.fn(async () => new Response('não registrar', { status: 400 }))
    expect(await sendManualEmail(config, 'tenant', 'lead@example.com', pdf, bad))
      .toEqual({ ok: false, code: 'resend_http_400', retry: false })
  })
})
