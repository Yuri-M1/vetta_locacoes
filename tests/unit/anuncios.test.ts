import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { graphErrorMessage, InstagramClient, InstagramError, instagramConfig } from '@/lib/integrations/instagram'
import {
  adSubtitle, buildCaption, costLines, depositText, formatAdMoney, hasTerms, shortCompanyName, yearLabel, type ListingAd,
} from '@/modules/listings/format'
import { adArt, listingToForm } from '@/modules/listings/form-values'
import { listingSchema } from '@/schemas/listings'

const ad: ListingAd = {
  listing_id: '00000000-0000-0000-0000-0000000000c1',
  public_code: 'dolphin01x',
  vehicle_id: '00000000-0000-0000-0000-0000000000e1',
  brand: 'BYD',
  model: 'Dolphin',
  version: 'GS 180EV',
  manufacture_year: 2024,
  model_year: 2025,
  color: 'Cinza',
  vehicle_status: 'disponivel',
  vehicle_type: 'Veículo de passeio',
  base_kind: 'carro',
  weekly_price: 1590,
  deposit_amount: 4000,
  deposit_installments: 4,
  deposit_installment_amount: 1000,
  maintenance_by: 'locador',
  insurance_by: 'locador',
  notes: 'Km livre.',
  active: true,
  company_name: 'Conexxa Locações',
  company_whatsapp: '+5561999990024',
  logo_path: null,
}

describe('arte e legenda do anúncio', () => {
  it('formata valores como no modelo (sem centavos quando inteiro)', () => {
    expect(formatAdMoney(4000)).toBe('R$ 4.000')
    expect(formatAdMoney(1590)).toBe('R$ 1.590')
    expect(formatAdMoney(1333.33)).toBe('R$ 1.333,33')
    expect(formatAdMoney(99.9)).toBe('R$ 99,90')
  })

  it('mostra o ano do veículo (fabricação/modelo)', () => {
    expect(yearLabel(2024, 2025)).toBe('2024/2025')
    expect(yearLabel(2025, 2025)).toBe('2025')
  })

  it('caução: à vista, parcelado e sem caução', () => {
    expect(depositText({ deposit_amount: 4000, deposit_installments: 1, deposit_installment_amount: 4000 })).toEqual({ main: 'R$ 4.000', sub: null })
    expect(depositText({ deposit_amount: 4000, deposit_installments: 3, deposit_installment_amount: 1333.33 }))
      .toEqual({ main: 'R$ 4.000', sub: 'em até 3x de R$ 1.333,33' })
    expect(depositText({ deposit_amount: 0, deposit_installments: 1, deposit_installment_amount: 0 })).toEqual({ main: 'Sem caução', sub: null })
  })

  it('manutenção e seguro: uma frase quando iguais, uma linha para cada quando diferentes', () => {
    expect(costLines('locador', 'locador')).toEqual(['Manutenção e seguro por nossa conta'])
    expect(costLines('motorista', 'motorista')).toEqual(['Manutenção e seguro por conta do motorista'])
    expect(costLines('dividido', 'dividido')).toEqual(['Manutenção e seguro divididos'])
    expect(costLines('dividido', 'motorista')).toEqual(['Manutenção dividida', 'Seguro por conta do motorista'])
  })

  it('nome curto da locadora no botão', () => {
    expect(shortCompanyName('Conexxa Locações')).toBe('Conexxa')
    expect(shortCompanyName('Vetta Locações Ltda')).toBe('Vetta')
    expect(shortCompanyName('Locadora')).toBe('Locadora')
    expect(shortCompanyName('Rota Certa Rent a Car')).toBe('Rota Certa')
  })

  it('subtítulo conforme o tipo de veículo', () => {
    expect(adSubtitle('carro')).toBe('Aluguel para motorista de app')
    expect(adSubtitle('moto')).toContain('moto')
    expect(adSubtitle('utilitario')).toBe('Aluguel para entregas')
  })

  it('textos da arte', () => {
    if (!hasTerms(ad)) throw new Error('anúncio incompleto')
    expect(adArt(ad, ad)).toEqual({
      companyName: 'Conexxa Locações',
      brand: 'BYD',
      model: 'Dolphin',
      year: '2024/2025',
      subtitle: 'Aluguel para motorista de app',
      deposit: { main: 'R$ 4.000', sub: 'em até 4x de R$ 1.000' },
      weekly: 'R$ 1.590',
      costs: ['Manutenção e seguro por nossa conta'],
      cta: 'Fale com a Conexxa',
    })
  })

  it('legenda com valores, ano, contato e hashtags', () => {
    if (!hasTerms(ad)) throw new Error('anúncio incompleto')
    const caption = buildCaption({ ...ad, insurance_by: 'dividido' })
    expect(caption).toContain('BYD Dolphin GS 180EV 2024/2025 para alugar!')
    expect(caption).toContain('Semana: R$ 1.590')
    expect(caption).toContain('Caução: R$ 4.000 (em até 4x de R$ 1.000)')
    expect(caption).toContain('Manutenção: por conta da locadora')
    expect(caption).toContain('Seguro: dividido entre locadora e motorista')
    expect(caption).toContain('Km livre.')
    expect(caption).toContain('(61) 99999-0024')
    expect(caption).toMatch(/#rodatrampo .*#byddolphin$/)
    expect(caption.length).toBeLessThanOrEqual(2200)
  })

  it('legenda sem WhatsApp indica o direct', () => {
    if (!hasTerms(ad)) throw new Error('anúncio incompleto')
    expect(buildCaption({ ...ad, company_whatsapp: null, notes: null })).toContain('Fale com a Conexxa Locações pelo direct.')
  })

  it('anúncio sem condições não tem arte', () => {
    expect(hasTerms({ ...ad, weekly_price: null })).toBe(false)
    expect(listingToForm({ ...ad, listing_id: null, weekly_price: null, deposit_amount: null, maintenance_by: null }))
      .toMatchObject({ weekly_price: '', deposit_amount: '', maintenance_by: '', active: true })
  })
})

describe('formulário do anúncio', () => {
  const base = { weekly_price: '1.590,00', deposit_amount: '4.000,00', deposit_installments: '4', maintenance_by: 'locador', insurance_by: 'dividido', notes: '', active: true }

  it('aceita e converte os valores', () => {
    const r = listingSchema.safeParse(base)
    expect(r.success && r.data).toEqual({ weekly_price: 1590, deposit_amount: 4000, deposit_installments: 4, maintenance_by: 'locador', insurance_by: 'dividido', notes: null, active: true })
  })

  it('sem caução, sem parcelas', () => {
    expect(listingSchema.safeParse({ ...base, deposit_amount: '', deposit_installments: '1' }).success).toBe(true)
    expect(listingSchema.safeParse({ ...base, deposit_amount: '', deposit_installments: '3' }).success).toBe(false)
  })

  it('recusa valor semanal vazio, responsável inválido e parcelas fora do limite', () => {
    expect(listingSchema.safeParse({ ...base, weekly_price: '' }).success).toBe(false)
    expect(listingSchema.safeParse({ ...base, maintenance_by: 'empresa' }).success).toBe(false)
    expect(listingSchema.safeParse({ ...base, deposit_installments: '25' }).success).toBe(false)
  })
})

describe('Instagram (Graph API)', () => {
  afterEach(() => vi.unstubAllEnvs())

  const config = { accessToken: 'EAAG-token', userId: '17841400000000000', host: 'graph.facebook.com', apiVersion: 'v23.0' }
  function fakeFetch(...responses: [number, unknown][]) {
    const queue = [...responses]
    return vi.fn<typeof fetch>(async () => {
      const [status, body] = queue.shift() ?? [200, {}]
      return new Response(JSON.stringify(body), { status })
    })
  }

  it('configuração exige token e id numérico da conta', () => {
    vi.stubEnv('INSTAGRAM_ACCESS_TOKEN', '')
    vi.stubEnv('INSTAGRAM_USER_ID', '')
    expect(instagramConfig()).toBeNull()
    vi.stubEnv('INSTAGRAM_ACCESS_TOKEN', 'EAAG-token')
    vi.stubEnv('INSTAGRAM_USER_ID', 'rodatrampo')
    expect(instagramConfig()).toBeNull()
    vi.stubEnv('INSTAGRAM_USER_ID', '17841400000000000')
    expect(instagramConfig()).toEqual(config)
    vi.stubEnv('INSTAGRAM_GRAPH_HOST', 'evil.example.com')
    expect(instagramConfig()).toBeNull()
  })

  it('publica: contêiner, aguarda, publica e busca o link', async () => {
    const f = fakeFetch(
      [200, { id: 'c1' }],
      [200, { status_code: 'IN_PROGRESS' }],
      [200, { status_code: 'FINISHED' }],
      [200, { id: '17900000000000001' }],
      [200, { permalink: 'https://www.instagram.com/p/ABC123/', id: '17900000000000001' }],
    )
    const wait = vi.fn(async () => undefined)
    const r = await new InstagramClient(config, f, wait).publishImage({ imageUrl: 'https://x.supabase.co/storage/v1/object/sign/a.jpg?token=t', caption: 'Legenda' })
    expect(r).toEqual({ mediaId: '17900000000000001', permalink: 'https://www.instagram.com/p/ABC123/' })
    expect(String(f.mock.calls[0][0])).toBe('https://graph.facebook.com/v23.0/17841400000000000/media')
    const first = f.mock.calls[0][1] as RequestInit & { headers: Record<string, string> }
    expect(first.method).toBe('POST')
    expect(first.headers.Authorization).toBe('Bearer EAAG-token')
    const body = new URLSearchParams(String(first.body))
    expect(body.get('image_url')).toContain('token=t')
    expect(body.get('caption')).toBe('Legenda')
    expect(String(f.mock.calls[1][0])).toBe('https://graph.facebook.com/v23.0/c1?fields=status_code%2Cstatus')
    expect(String(f.mock.calls[3][0])).toBe('https://graph.facebook.com/v23.0/17841400000000000/media_publish')
    expect(new URLSearchParams(String(f.mock.calls[3][1]?.body)).get('creation_id')).toBe('c1')
    expect(wait).toHaveBeenCalledTimes(1)
    // O token nunca vai na URL.
    expect(f.mock.calls.every((c) => !String(c[0]).includes('EAAG'))).toBe(true)
  })

  it('contêiner com erro interrompe a publicação', async () => {
    const f = fakeFetch([200, { id: 'c1' }], [200, { status_code: 'ERROR', status: 'Error: image aspect ratio' }])
    await expect(new InstagramClient(config, f, async () => undefined).publishImage({ imageUrl: 'https://x/a.jpg', caption: 'L' }))
      .rejects.toThrow(/recusou a imagem/)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('erros da Graph API em português e sem o token', async () => {
    const f = fakeFetch([400, { error: { message: 'Invalid OAuth access token.', code: 190 } }])
    const p = new InstagramClient(config, f).publishImage({ imageUrl: 'https://x/a.jpg', caption: 'L' })
    await expect(p).rejects.toBeInstanceOf(InstagramError)
    await expect(new InstagramClient(config, fakeFetch([400, { error: { message: 'x', code: 190 } }])).publishImage({ imageUrl: 'https://x/a.jpg', caption: 'L' }))
      .rejects.toThrow('Token do Instagram inválido ou expirado (INSTAGRAM_ACCESS_TOKEN).')
    expect(graphErrorMessage({ error: { code: 4, message: 'Application request limit reached' } }, 400)).toMatch(/Limite de publicações/)
    expect(graphErrorMessage({ error: { code: 1, message: 'bad https://graph?access_token=SEGREDO&x=1' } }, 500)).not.toContain('SEGREDO')
  })

  it('publicado mesmo sem conseguir o link', async () => {
    const f = fakeFetch([200, { id: 'c1' }], [200, { status_code: 'FINISHED' }], [200, { id: '179' }], [500, { error: { message: 'x', code: 2 } }])
    await expect(new InstagramClient(config, f, async () => undefined).publishImage({ imageUrl: 'https://x/a.jpg', caption: 'L' }))
      .resolves.toEqual({ mediaId: '179', permalink: null })
  })
})
