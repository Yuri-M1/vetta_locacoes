import { formatDateTime } from '@/lib/br/date'
import { formatPhone } from '@/lib/br/phone'
import { emailSiteUrl, renderLayout, type Block, type RenderedEmail } from '@/modules/emails/templates'

/**
 * E-mails do cadastro do motorista interessado: confirmação ao motorista, aviso aos administradores
 * da locadora e resultado da análise. O aviso à locadora leva só o nome (os dados ficam no sistema).
 */

type LeadEmailBase = {
  leadId: string
  fullName: string
  vehicleLabel: string
  companyName: string
  companyWhatsapp?: string | null
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name

const driverFooter = (company: string) =>
  `Você recebeu este e-mail porque se cadastrou para um veículo anunciado pela ${company} no Rodatrampo.`

function contactBlock(company: string, whatsapp?: string | null): Block[] {
  return whatsapp
    ? [{ type: 'muted', text: `Para falar com a ${company}, responda a este e-mail ou chame no WhatsApp ${formatPhone(whatsapp)}.` }]
    : [{ type: 'muted', text: `Para falar com a ${company}, responda a este e-mail.` }]
}

export function leadConfirmationEmail(d: LeadEmailBase & { submittedAt: string | Date }): RenderedEmail {
  const subject = `Cadastro recebido: ${d.vehicleLabel} | ${d.companyName}`
  const { html, text } = renderLayout({
    preheader: `A ${d.companyName} está analisando o seu cadastro.`,
    eyebrow: 'Cadastro recebido',
    title: `Recebemos o seu cadastro, ${firstName(d.fullName)}!`,
    blocks: [
      { type: 'p', text: `Seu cadastro para o ${d.vehicleLabel} foi enviado à ${d.companyName}, que vai analisar os seus dados e documentos.` },
      { type: 'p', text: `Quando a análise terminar, a ${d.companyName} entra em contato com você por e-mail ou WhatsApp.` },
      { type: 'facts', rows: [['Locadora', d.companyName], ['Veículo', d.vehicleLabel], ['Enviado em', formatDateTime(d.submittedAt)]] },
      ...contactBlock(d.companyName, d.companyWhatsapp),
    ],
    tenantName: d.companyName,
    footer: driverFooter(d.companyName),
  })
  return { subject, html, text }
}

export function leadTenantNoticeEmail(d: LeadEmailBase & { submittedAt: string | Date }): RenderedEmail {
  const subject = `Novo motorista interessado: ${d.vehicleLabel}`
  const { html, text } = renderLayout({
    preheader: `${d.fullName} se cadastrou pelo link do anúncio.`,
    eyebrow: 'Motorista interessado',
    title: `${firstName(d.fullName)} quer alugar o ${d.vehicleLabel}`,
    blocks: [
      { type: 'p', text: `Um motorista preencheu o cadastro pelo link do anúncio. Os dados e documentos estão no Rodatrampo para a sua análise.` },
      { type: 'facts', rows: [['Motorista', d.fullName], ['Veículo', d.vehicleLabel], ['Recebido em', formatDateTime(d.submittedAt)]] },
      { type: 'muted', text: 'Depois de analisar, aprove ou reprove no sistema: o motorista recebe o resultado por e-mail.' },
    ],
    cta: { label: 'Analisar cadastro', href: `${emailSiteUrl()}/motoristas/interessados/${d.leadId}` },
    tenantName: d.companyName,
  })
  return { subject, html, text }
}

export function leadDecisionEmail(d: LeadEmailBase & { approved: boolean; note?: string | null }): RenderedEmail {
  if (d.approved) {
    const { html, text } = renderLayout({
      preheader: `A ${d.companyName} aprovou o seu cadastro.`,
      eyebrow: 'Cadastro aprovado',
      title: 'Seu cadastro foi aprovado!',
      tone: 'positive',
      blocks: [
        { type: 'p', text: `Boa notícia, ${firstName(d.fullName)}: a ${d.companyName} aprovou o seu cadastro para o ${d.vehicleLabel}.` },
        { type: 'p', text: 'A locadora vai falar com você por e-mail ou WhatsApp para combinar os próximos passos (contrato, caução e retirada do veículo).' },
        ...(d.note ? [{ type: 'p', text: `Recado da locadora: “${d.note}”` } as Block] : []),
        ...contactBlock(d.companyName, d.companyWhatsapp),
      ],
      tenantName: d.companyName,
      footer: driverFooter(d.companyName),
    })
    return { subject: `Cadastro aprovado | ${d.companyName}`, html, text }
  }
  const { html, text } = renderLayout({
    preheader: `Veja o que a ${d.companyName} precisa para continuar.`,
    eyebrow: 'Resultado da análise',
    title: 'Seu cadastro não foi aprovado',
    tone: 'warning',
    blocks: [
      { type: 'p', text: `${firstName(d.fullName)}, a ${d.companyName} analisou o seu cadastro para o ${d.vehicleLabel} e não pôde aprová-lo por enquanto.` },
      { type: 'p', text: 'Motivo informado pela locadora:' },
      { type: 'p', text: `“${d.note ?? ''}”` },
      { type: 'p', text: 'Se o motivo for um documento, responda a este e-mail com o arquivo pedido ou envie pelo WhatsApp da locadora.' },
      ...contactBlock(d.companyName, d.companyWhatsapp),
    ],
    tenantName: d.companyName,
    footer: driverFooter(d.companyName),
  })
  return { subject: `Resultado do seu cadastro | ${d.companyName}`, html, text }
}
