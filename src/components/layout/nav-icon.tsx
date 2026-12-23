import {
  BarChart3, Calculator, Car, ClipboardCheck, FileSignature, KeyRound, LayoutDashboard, MessageCircle, Settings, Users, Wallet, Wrench,
} from 'lucide-react'

/** Ícones referenciados por nome para atravessar a fronteira servidor → cliente. */
export const NAV_ICONS = {
  '/dashboard': LayoutDashboard,
  '/motoristas': Users,
  '/veiculos': Car,
  '/locacoes': KeyRound,
  '/financeiro': Wallet,
  '/manutencao': Wrench,
  '/contratos': FileSignature,
  '/vistorias': ClipboardCheck,
  '/mensagens': MessageCircle,
  '/relatorios': BarChart3,
  '/simulacoes': Calculator,
  '/configuracoes': Settings,
} as const

export type NavHref = keyof typeof NAV_ICONS
export type ClientNavItem = { href: NavHref; label: string; mobile: 'primary' | 'more'; group: string }
