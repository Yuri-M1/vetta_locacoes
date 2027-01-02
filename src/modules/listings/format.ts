import { formatPhone } from '@/lib/br/phone'
import type { Database } from '@/types/database'

type Enums = Database['public']['Enums']
export type CostResponsibility = Enums['cost_responsibility']
export type BaseKind = Enums['vehicle_base_kind']

/** Dados da arte e da legenda (public.vehicle_listing_ad). Sem anúncio, os campos do anúncio vêm nulos. */
export type ListingAd = {
  listing_id: string | null
  /** Código do link público de cadastro do motorista interessado. */
  public_code: string | null
  vehicle_id: string
  brand: string
  model: string
  version: string | null
  manufacture_year: number
  model_year: number
  color: string
  vehicle_status: Enums['vehicle_status']
  vehicle_type: string | null
  base_kind: BaseKind
  weekly_price: number | null
  deposit_amount: number | null
  deposit_installments: number | null
  deposit_installment_amount: number | null
  maintenance_by: CostResponsibility | null
  insurance_by: CostResponsibility | null
  notes: string | null
  active: boolean | null
  company_name: string
  company_whatsapp: string | null
  logo_path: string | null
}

/** Condições já preenchidas (o que a arte precisa para ser desenhada). */
export type ListingTerms = {
  weekly_price: number
  deposit_amount: number
  deposit_installments: number
  deposit_installment_amount: number
  maintenance_by: CostResponsibility
  insurance_by: CostResponsibility
}

const whole = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const cents = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Valor do anúncio: sem centavos quando inteiro ("R$ 1.590"), com centavos quando houver ("R$ 1.333,33"). */
export function formatAdMoney(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return `R$ ${Number.isInteger(rounded) ? whole.format(rounded) : cents.format(rounded)}`
}

/** Ano do veículo: "2025" ou "2024/2025" (fabricação/modelo). */
export function yearLabel(manufactureYear: number, modelYear: number): string {
  return manufactureYear === modelYear ? String(modelYear) : `${manufactureYear}/${modelYear}`
}

export function adSubtitle(kind: BaseKind): string {
  switch (kind) {
    case 'moto':
      return 'Aluguel de moto para entregas e app'
    case 'utilitario':
    case 'caminhao':
      return 'Aluguel para entregas'
    default:
      return 'Aluguel para motorista de app'
  }
}

/** Nome curto da locadora para o botão ("Conexxa Locações Ltda" → "Conexxa"). */
export function shortCompanyName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\s,.-]+(ltda|me|epp|eireli|s\/?a|slu)\.?$/i, '')
    .replace(/\s+(loca[cç](õ|o)es|locadora|aluguel de (carros|ve[ií]culos)|rent a car)$/i, '')
    .trim()
  return cleaned.length >= 2 ? cleaned : name.trim()
}

/** Caução na arte: valor principal e linha de parcelamento. */
export function depositText(t: Pick<ListingTerms, 'deposit_amount' | 'deposit_installments' | 'deposit_installment_amount'>): { main: string; sub: string | null } {
  if (t.deposit_amount <= 0) return { main: 'Sem caução', sub: null }
  return {
    main: formatAdMoney(t.deposit_amount),
    sub: t.deposit_installments > 1 ? `em até ${t.deposit_installments}x de ${formatAdMoney(t.deposit_installment_amount)}` : null,
  }
}

const SHORT: Record<CostResponsibility, { f: string; m: string }> = {
  locador: { f: 'por nossa conta', m: 'por nossa conta' },
  motorista: { f: 'por conta do motorista', m: 'por conta do motorista' },
  dividido: { f: 'dividida', m: 'dividido' },
}

/**
 * Manutenção e seguro na arte, na voz da locadora (como no modelo de referência).
 * Iguais: uma frase. Diferentes: uma linha para cada.
 */
export function costLines(maintenance: CostResponsibility, insurance: CostResponsibility): string[] {
  if (maintenance === insurance) {
    if (maintenance === 'dividido') return ['Manutenção e seguro divididos']
    return [`Manutenção e seguro ${SHORT[maintenance].m}`]
  }
  return [`Manutenção ${SHORT[maintenance].f}`, `Seguro ${SHORT[insurance].m}`]
}

/** Na legenda quem fala é o @rodatrampo: "por conta da locadora". */
function costCaption(r: CostResponsibility, feminine: boolean): string {
  if (r === 'locador') return 'por conta da locadora'
  if (r === 'motorista') return 'por conta do motorista'
  return `${feminine ? 'dividida' : 'dividido'} entre locadora e motorista`
}

function hashtag(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
}

const HASHTAGS: Record<BaseKind, string[]> = {
  carro: ['alugueldecarro', 'carroparaapp', 'motoristadeapp', 'uber', '99pop'],
  moto: ['alugueldemoto', 'motoboy', 'entregador', 'ifood', 'motoparaentrega'],
  utilitario: ['alugueldeutilitario', 'entregas', 'fretes', 'lalamove', 'mercadolivre'],
  caminhao: ['alugueldecaminhao', 'entregas', 'fretes', 'logistica'],
}

/** Legenda da publicação no Instagram @rodatrampo (até 2.200 caracteres). */
export function buildCaption(ad: ListingAd & ListingTerms): string {
  const title = [ad.brand, ad.model, ad.version].filter(Boolean).join(' ')
  const deposit = depositText(ad)
  const lines = [
    `🚗 ${title} ${yearLabel(ad.manufacture_year, ad.model_year)} para alugar!`,
    `${adSubtitle(ad.base_kind)} com a ${ad.company_name}.`,
    '',
    `💰 Semana: ${formatAdMoney(ad.weekly_price)}`,
    `🔐 Caução: ${deposit.main}${deposit.sub ? ` (${deposit.sub})` : ''}`,
    `🛠️ Manutenção: ${costCaption(ad.maintenance_by, true)}`,
    `🛡️ Seguro: ${costCaption(ad.insurance_by, false)}`,
  ]
  if (ad.notes) lines.push('', ad.notes.trim())
  lines.push(
    '',
    ad.company_whatsapp
      ? `📲 Fale com a ${ad.company_name} no WhatsApp: ${formatPhone(ad.company_whatsapp)}`
      : `📲 Fale com a ${ad.company_name} pelo direct.`,
    '',
    ['rodatrampo', ...HASHTAGS[ad.base_kind], hashtag(`${ad.brand}${ad.model}`)].filter(Boolean).map((h) => `#${h}`).join(' '),
  )
  const caption = lines.join('\n')
  return caption.length <= 2200 ? caption : `${caption.slice(0, 2199)}…`
}

/** Anúncio com todas as condições preenchidas? */
export function hasTerms(ad: ListingAd): ad is ListingAd & ListingTerms {
  return ad.weekly_price !== null && ad.deposit_amount !== null && ad.deposit_installments !== null
    && ad.deposit_installment_amount !== null && ad.maintenance_by !== null && ad.insurance_by !== null
}
