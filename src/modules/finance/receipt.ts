import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { formatCep } from '@/lib/br/cep'
import { lessorDocument } from '@/lib/company-document'
import { formatCpf } from '@/lib/br/cpf'
import { formatDate, formatDateTime } from '@/lib/br/date'
import { valorPorExtenso } from '@/lib/br/extenso'
import { formatBRL } from '@/lib/br/money'
import { formatPhone } from '@/lib/br/phone'
import { formatPlate } from '@/lib/br/vehicle'
import { PAYMENT_METHODS } from '@/lib/labels'
import { formatRentalNumber } from '@/lib/rentals'
import { getPayment } from './queries'

const ADJUSTMENT_LINE = { multa: 'Multa por atraso (incluída)', juros: 'Juros de mora (incluídos)', desconto: 'Desconto concedido' } as const

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** "20 de dezembro de 2026" a partir de AAAA-MM-DD. */
export function dateLong(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return `${d} de ${MONTHS[m - 1]} de ${y}`
}

export type Receipt = NonNullable<Awaited<ReturnType<typeof getReceipt>>>

/** Dados do recibo de um recebimento: mesmos textos na página e no PDF. */
export async function getReceipt(paymentId: string) {
  const found = await getPayment(paymentId)
  if (!found) return null
  const { payment: p, adjustments } = found
  const supabase = await createClient()
  const { data: c } = await supabase
    .from('company_settings')
    .select('person_type, legal_name, trade_name, cnpj, cpf, phone, email, address_street, address_number, address_complement, address_district, address_city, address_state, address_zip')
    .eq('id', 1)
    .maybeSingle()

  const companyName = c?.legal_name || c?.trade_name || 'Vetta Locações'
  const street = [c?.address_street, c?.address_number].filter(Boolean).join(', ')
  const address = [
    [street, c?.address_complement].filter(Boolean).join(' - '),
    c?.address_district,
    [c?.address_city, c?.address_state].filter(Boolean).join('/'),
    c?.address_zip ? `CEP ${formatCep(c.address_zip)}` : null,
  ].filter(Boolean).join(' · ')
  const contact = [c?.phone ? formatPhone(c.phone) : null, c?.email].filter(Boolean).join(' · ')

  const rc = p.receivable
  const what = rc.kind === 'aluguel'
    ? `parcela ${rc.installment_number} do aluguel${rc.period_start && rc.period_end ? ` (período de ${formatDate(rc.period_start)} a ${formatDate(rc.period_end)})` : ''}`
    : 'cobrança de quilometragem excedente'
  const body =
    `Recebemos de ${p.driver.full_name}, CPF ${formatCpf(p.driver.cpf)}, a importância de ${formatBRL(p.amount)} ` +
    `(${valorPorExtenso(Number(p.amount))}), referente à ${what} da locação ${formatRentalNumber(p.rental.number)}, ` +
    `veículo ${p.vehicle.brand} ${p.vehicle.model}, placa ${formatPlate(p.vehicle.plate)}, com vencimento em ${formatDate(rc.due_date)}.`

  const lines: { label: string; value: string }[] = [
    { label: 'Data do pagamento', value: formatDate(p.paid_on) },
    { label: 'Forma de pagamento', value: PAYMENT_METHODS[p.method] },
    ...(p.reference ? [{ label: 'Identificação', value: p.reference }] : []),
    { label: 'Valor da parcela', value: formatBRL(rc.original_amount) },
    ...adjustments.filter((a) => !a.reversed_at).map((a) => ({
      label: ADJUSTMENT_LINE[a.kind],
      value: formatBRL(a.kind === 'desconto' ? -Number(a.amount) : Number(a.amount)),
    })),
    { label: 'Valor recebido', value: formatBRL(p.amount) },
  ]

  return {
    payment: p,
    number: String(p.receipt_number).padStart(6, '0'),
    company: {
      name: companyName,
      tradeName: c?.trade_name && c.trade_name !== companyName ? c.trade_name : null,
      document: lessorDocument(c),
      address: address || null,
      contact: contact || null,
      city: c?.address_city ?? null,
    },
    body,
    lines,
    place: `${c?.address_city ? `${c.address_city}, ` : ''}${dateLong(p.paid_on)}.`,
    registered: `Registrado por ${p.author?.full_name ?? 'usuário removido'} em ${formatDateTime(p.created_at)}.`,
    reversed: p.reversed_at
      ? `ESTORNADO em ${formatDateTime(p.reversed_at)}${p.reverser?.full_name ? ` por ${p.reverser.full_name}` : ''}. Motivo: ${p.reversal_reason ?? '—'}. Este recibo não tem validade.`
      : null,
  }
}
