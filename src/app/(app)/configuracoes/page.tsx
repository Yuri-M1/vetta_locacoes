import type { Metadata } from 'next'
import Link from 'next/link'
import { Building2, ChevronRight, FileText, Tags, UserRound, Users } from 'lucide-react'
import { requireProfile } from '@/lib/auth/session'
import { can } from '@/lib/auth/permissions'
import { PageHeader } from '@/components/layout/page-header'

export const metadata: Metadata = { title: 'Configurações' }

export default async function SettingsPage() {
  const profile = await requireProfile()
  const isAdmin = can(profile.role, 'settings.company')
  const isManager = can(profile.role, 'maintenance.categories')

  const available = [
    ...(isAdmin
      ? [
          { href: '/configuracoes/empresa', icon: Building2, title: 'Dados da empresa', description: 'Locador (CNPJ ou CPF), endereço, Pix e padrões de cobrança.' },
          { href: '/configuracoes/usuarios', icon: Users, title: 'Usuários e permissões', description: 'Acessos da equipe e papéis.' },
          { href: '/configuracoes/contratos', icon: FileText, title: 'Contratos e integrações', description: 'Modelos de contrato, WhatsApp e assinatura eletrônica gov.br.' },
        ]
      : []),
    { href: '/configuracoes/categorias-manutencao', icon: Tags, title: 'Categorias de manutenção', description: isManager ? 'Tipos de serviço e intervalos preventivos.' : 'Consulte os tipos de serviço e intervalos preventivos.' },
    { href: '/perfil', icon: UserRound, title: 'Meu perfil', description: 'Seus dados e sua senha.' },
  ]

  return (
    <>
      <PageHeader title="Configurações" />
      <ul className="grid gap-2">
        {available.map(({ href, icon: Icon, title, description }) => (
          <li key={href}>
            <Link href={href} className="flex min-h-16 items-center gap-4 rounded-xl bg-card px-4 py-3 shadow-card ring-1 ring-foreground/10 transition-colors hover:bg-secondary">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
                <Icon className="size-5 text-gold" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{title}</span>
                <span className="block text-sm text-muted-foreground">{description}</span>
              </span>
              <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
