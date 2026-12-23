import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { LOGO_WIDTH } from '@/components/common/logo'
import { BRAND } from '@/lib/brand'
import { isValidCnpj } from '@/lib/br/cnpj'

const read = (p: string) => fs.readFileSync(path.resolve(p), 'utf8')

describe('identidade Rodatrampo', () => {
  it('nome, slogan e domínio', () => {
    expect(BRAND.name).toBe('Rodatrampo')
    expect(BRAND.domain).toBe('rodatrampo.com')
    expect(BRAND.slogan.length).toBeGreaterThan(5)
  })

  it('crédito da desenvolvedora com CNPJ válido', () => {
    expect(BRAND.developer.name).toBe('Vetta Locações')
    expect(isValidCnpj(BRAND.developer.cnpj)).toBe(true)
  })

  it('arquivos do logotipo existem e batem com o componente', () => {
    for (const tone of ['escuro', 'claro']) {
      const svg = read(`public/brand/rodatrampo-logo-${tone}.svg`)
      expect(svg).toContain(`viewBox="0 0 ${LOGO_WIDTH} 100"`)
      expect(svg).toContain('aria-label="Rodatrampo"')
      expect(svg).not.toMatch(/<text|font-family/) // letras em contorno: não depende de fonte instalada
    }
    expect(read('public/brand/rodatrampo-simbolo.svg')).toContain('viewBox="0 0 120 100"')
    expect(fs.existsSync(path.resolve('public/brand/rodatrampo-logo-documento.png'))).toBe(true)
  })

  it('o service worker guarda os logotipos novos', () => {
    const sw = read('public/sw.js')
    expect(sw).toContain("'rodatrampo-v1'")
    expect(sw).toContain('/brand/rodatrampo-simbolo.svg')
    expect(sw).not.toContain('vetta-logo')
  })
})
