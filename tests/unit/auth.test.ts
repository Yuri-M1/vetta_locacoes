import { describe, expect, it } from 'vitest'
import { can } from '@/lib/auth/permissions'
import { loginSchema, newPasswordSchema, safeNextPath } from '@/schemas/auth'
import { isPublicPath } from '@/lib/auth/routes'
import { navItemsFor } from '@/components/layout/nav-items'

describe('permissões', () => {
  it('administrador acessa tudo', () => {
    expect(can('admin', 'settings.users')).toBe(true)
    expect(can('admin', 'finance.manage')).toBe(true)
  })
  it('gerente acessa financeiro, mas não configurações', () => {
    expect(can('gerente', 'finance.view')).toBe(true)
    expect(can('gerente', 'settings.company')).toBe(false)
    expect(can('gerente', 'settings.users')).toBe(false)
  })
  it('operador não acessa financeiro nem configurações restritas', () => {
    expect(can('operador', 'drivers.manage')).toBe(true)
    expect(can('operador', 'finance.view')).toBe(false)
    expect(can('operador', 'settings.company')).toBe(false)
  })
  it('sem papel, sem acesso', () => {
    expect(can(null, 'dashboard.view')).toBe(false)
  })
  it('menu do operador não mostra Financeiro nem Relatórios', () => {
    const hrefs = navItemsFor('operador').map((i) => i.href)
    expect(hrefs).not.toContain('/financeiro')
    expect(hrefs).not.toContain('/relatorios')
    expect(hrefs).toContain('/motoristas')
  })
})

describe('redirecionamento seguro', () => {
  it('aceita apenas caminhos internos', () => {
    expect(safeNextPath('/veiculos?x=1')).toBe('/veiculos?x=1')
    expect(safeNextPath('https://malicioso.com')).toBe('/dashboard')
    expect(safeNextPath('//malicioso.com')).toBe('/dashboard')
    expect(safeNextPath('/\\malicioso.com')).toBe('/dashboard')
    expect(safeNextPath(null)).toBe('/dashboard')
  })
})

describe('rotas públicas do proxy', () => {
  it('identifica rotas públicas sem falsos positivos', () => {
    expect(isPublicPath('/login')).toBe(true)
    expect(isPublicPath('/marca/logo')).toBe(true)
    expect(isPublicPath('/auth/confirm')).toBe(true)
    expect(isPublicPath('/recuperar-senha')).toBe(true)
    expect(isPublicPath('/dashboard')).toBe(false)
    expect(isPublicPath('/loginx')).toBe(false)
    expect(isPublicPath('/authority')).toBe(false)
    expect(isPublicPath('/redefinir-senha')).toBe(false)
  })

  it('apresentação, cadastro e textos legais são públicos; painel da plataforma e assinatura não', () => {
    expect(isPublicPath('/')).toBe(true)
    expect(isPublicPath('/cadastro')).toBe(true)
    expect(isPublicPath('/termos')).toBe(true)
    expect(isPublicPath('/privacidade')).toBe(true)
    expect(isPublicPath('/admin')).toBe(false)
    expect(isPublicPath('/assinatura')).toBe(false)
    expect(isPublicPath('/cadastros')).toBe(false)
  })
})

describe('schemas de autenticação', () => {
  it('normaliza e-mail no login', () => {
    const r = loginSchema.parse({ email: '  Admin@Vetta.COM ', password: 'x' })
    expect(r.email).toBe('admin@vetta.com')
  })
  it('exige senha forte e confirmação igual', () => {
    expect(newPasswordSchema.safeParse({ password: 'fraca', confirm: 'fraca' }).success).toBe(false)
    expect(newPasswordSchema.safeParse({ password: 'Forte1234', confirm: 'Forte1235' }).success).toBe(false)
    expect(newPasswordSchema.safeParse({ password: 'Forte1234', confirm: 'Forte1234' }).success).toBe(true)
  })
})

import { initials } from '@/lib/initials'
describe('iniciais do avatar', () => {
  it('ignora sufixos e partículas', () => {
    expect(initials('Ana Administradora (DEMO)')).toBe('AA')
    expect(initials('João da Silva')).toBe('JS')
    expect(initials('Maria')).toBe('M')
    expect(initials('(x)')).toBe('?')
  })
})
