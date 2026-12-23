import { can, type AppRole, type Permission } from '@/lib/auth/permissions'
import type { ClientNavItem, NavHref } from './nav-icon'

type NavItem = ClientNavItem & { permission: Permission }

/** Itens de navegação. `mobile: 'primary'` vai para a barra inferior; `more` para a aba "Mais". */
export const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Painel', permission: 'dashboard.view', mobile: 'primary', group: 'Operação' },
  { href: '/motoristas', label: 'Motoristas', permission: 'drivers.manage', mobile: 'primary', group: 'Operação' },
  { href: '/veiculos', label: 'Veículos', permission: 'vehicles.manage', mobile: 'primary', group: 'Operação' },
  { href: '/locacoes', label: 'Locações', permission: 'rentals.manage', mobile: 'primary', group: 'Operação' },
  { href: '/financeiro', label: 'Financeiro', permission: 'finance.view', mobile: 'primary', group: 'Gestão' },
  { href: '/manutencao', label: 'Manutenção', permission: 'maintenance.manage', mobile: 'more', group: 'Gestão' },
  { href: '/contratos', label: 'Contratos', permission: 'contracts.manage', mobile: 'more', group: 'Gestão' },
  { href: '/vistorias', label: 'Vistorias', permission: 'rentals.manage', mobile: 'more', group: 'Gestão' },
  { href: '/mensagens', label: 'Mensagens', permission: 'messages.send', mobile: 'more', group: 'Gestão' },
  { href: '/relatorios', label: 'Relatórios', permission: 'reports.view', mobile: 'more', group: 'Gestão' },
  { href: '/simulacoes', label: 'Simulações', permission: 'simulations.manage', mobile: 'more', group: 'Gestão' },
  { href: '/configuracoes', label: 'Configurações', permission: 'dashboard.view', mobile: 'more', group: 'Sistema' },
]

export function navItemsFor(role: AppRole): ClientNavItem[] {
  return NAV_ITEMS.filter((item) => can(role, item.permission)).map(({ href, label, mobile, group }) => ({ href, label, mobile, group }))
}

export function isActivePath(pathname: string, href: NavHref | string) {
  return pathname === href || pathname.startsWith(`${href}/`)
}
