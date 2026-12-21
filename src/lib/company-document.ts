import { formatCnpj } from '@/lib/br/cnpj'
import { formatCpf } from '@/lib/br/cpf'

/** Documento do locador para cabeçalhos de recibos e PDFs: "CNPJ 12.345.678/0001-95" ou "CPF 123.456.789-09". */
export function lessorDocument(c: { person_type?: string | null; cnpj?: string | null; cpf?: string | null } | null | undefined): string | null {
  if (!c) return null
  if (c.person_type === 'pf') return c.cpf ? `CPF ${formatCpf(c.cpf)}` : null
  return c.cnpj ? `CNPJ ${formatCnpj(c.cnpj)}` : null
}
