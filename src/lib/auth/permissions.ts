import type { Database } from '@/types/database'

export type AppRole = Database['public']['Enums']['app_role']

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: 'Administrador',
  gerente: 'Gerente',
  operador: 'Operador',
}

export const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  admin: 'Acesso total, incluindo configurações, usuários e permissões.',
  gerente: 'Veículos, motoristas, locações, manutenção, financeiro e simulações.',
  operador: 'Cadastros e operações do dia a dia, sem configurações financeiras e administrativas.',
}

/**
 * Matriz de permissões da aplicação (camada de interface e Server Actions).
 * A mesma regra é aplicada no banco por RLS — esta matriz nunca é a única barreira.
 */
export const PERMISSIONS = {
  'dashboard.view': ['admin', 'gerente', 'operador'],
  'drivers.manage': ['admin', 'gerente', 'operador'],
  'vehicles.manage': ['admin', 'gerente', 'operador'],
  'vehicles.types': ['admin', 'gerente'],
  'vehicles.listing': ['admin', 'gerente'],
  'drivers.leads': ['admin'],
  'rentals.manage': ['admin', 'gerente', 'operador'],
  'rentals.amend': ['admin', 'gerente'],
  'rentals.concurrent': ['admin'],
  'maintenance.manage': ['admin', 'gerente', 'operador'],
  'maintenance.categories': ['admin', 'gerente'],
  'maintenance.cancel': ['admin', 'gerente'],
  'records.delete': ['admin', 'gerente'],
  'documents.delete': ['admin', 'gerente'],
  'finance.view': ['admin', 'gerente'],
  'finance.manage': ['admin', 'gerente'],
  'contracts.manage': ['admin', 'gerente', 'operador'],
  'contracts.cancel': ['admin', 'gerente'],
  'contracts.templates': ['admin'],
  'inspections.cancel': ['admin', 'gerente'],
  'messages.send': ['admin', 'gerente', 'operador'],
  'messages.broadcast': ['admin', 'gerente'],
  'messages.templates': ['admin'],
  'reports.view': ['admin', 'gerente'],
  'simulations.manage': ['admin', 'gerente'],
  'settings.company': ['admin'],
  'settings.users': ['admin'],
  'audit.view': ['admin'],
} as const satisfies Record<string, readonly AppRole[]>

export type Permission = keyof typeof PERMISSIONS

export function can(role: AppRole | null | undefined, permission: Permission): boolean {
  if (!role) return false
  return (PERMISSIONS[permission] as readonly AppRole[]).includes(role)
}
