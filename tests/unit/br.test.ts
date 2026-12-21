import { describe, expect, it } from 'vitest'
import { formatCnpj, formatDocument, isValidCnpj, normalizeCnpj } from '@/lib/br/cnpj'
import { formatCpf, isValidCpf } from '@/lib/br/cpf'
import { formatPhone, isMobilePhone, maskPhone, toE164 } from '@/lib/br/phone'
import { formatCep, normalizeCep } from '@/lib/br/cep'
import { formatBRL, maskMoneyInput, parseBRL, toCents } from '@/lib/br/money'
import { formatDate, formatDateTime, parseBRDate } from '@/lib/br/date'

describe('CPF', () => {
  it('valida dígitos verificadores', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true)
    expect(isValidCpf('52998224725')).toBe(true)
    expect(isValidCpf('529.982.247-24')).toBe(false)
  })
  it('rejeita sequências repetidas e tamanho errado', () => {
    expect(isValidCpf('111.111.111-11')).toBe(false)
    expect(isValidCpf('1234567890')).toBe(false)
  })
  it('formata progressivamente', () => {
    expect(formatCpf('52998224725')).toBe('529.982.247-25')
    expect(formatCpf('5299')).toBe('529.9')
  })
})

describe('CNPJ', () => {
  it('valida CNPJ numérico', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true)
    expect(isValidCnpj('11.222.333/0001-82')).toBe(false)
    expect(isValidCnpj('00.000.000/0000-00')).toBe(false)
  })
  it('valida CNPJ alfanumérico (IN RFB 2.229/2024)', () => {
    expect(isValidCnpj('12.ABC.345/01DE-35')).toBe(true)
    expect(isValidCnpj('12abc34501de35')).toBe(true) // aceita minúsculas
    expect(isValidCnpj('12.ABC.345/01DE-36')).toBe(false)
    expect(isValidCnpj('12.ABC.345/01DE-3A')).toBe(false) // DV sempre numérico
  })
  it('normaliza e formata', () => {
    expect(normalizeCnpj('12.abc.345/01de-35')).toBe('12ABC34501DE35')
    expect(formatCnpj('12ABC34501DE35')).toBe('12.ABC.345/01DE-35')
    expect(formatCnpj('11222333000181')).toBe('11.222.333/0001-81')
  })
  it('formatDocument escolhe CPF ou CNPJ', () => {
    expect(formatDocument('52998224725')).toBe('529.982.247-25')
    expect(formatDocument('11222333000181')).toBe('11.222.333/0001-81')
  })
})

describe('Telefone', () => {
  it('converte para E.164', () => {
    expect(toE164('(11) 98765-4321')).toBe('+5511987654321')
    expect(toE164('+55 21 3456-7890')).toBe('+552134567890')
    expect(toE164('123')).toBeNull()
    expect(toE164('')).toBeNull()
  })
  it('identifica celular', () => {
    expect(isMobilePhone('(11) 98765-4321')).toBe(true)
    expect(isMobilePhone('(11) 3456-7890')).toBe(false)
  })
  it('formata e mascara', () => {
    expect(formatPhone('+5511987654321')).toBe('(11) 98765-4321')
    expect(maskPhone('11987654321')).toBe('(11) 98765-4321')
    expect(maskPhone('1134567890')).toBe('(11) 3456-7890')
    expect(maskPhone('119')).toBe('(11) 9')
  })
})

describe('CEP', () => {
  it('normaliza e formata', () => {
    expect(normalizeCep('01310-100')).toBe('01310100')
    expect(formatCep('01310100')).toBe('01310-100')
  })
})

describe('Dinheiro', () => {
  it('formata em BRL', () => {
    expect(formatBRL(1250)).toBe('R$ 1.250,00')
    expect(formatBRL('5000.5')).toBe('R$ 5.000,50')
    expect(formatBRL(-10)).toBe('-R$ 10,00')
  })
  it('interpreta valores digitados', () => {
    expect(parseBRL('1.250,50')).toBe(1250.5)
    expect(parseBRL('R$ 1.250,00')).toBe(1250)
    expect(parseBRL('1250.50')).toBe(1250.5)
    expect(parseBRL('1.250')).toBe(1250)
    expect(parseBRL('abc')).toBeNull()
    expect(parseBRL('1,234')).toBeNull()
  })
  it('máscara de digitação entra pelos centavos', () => {
    expect(maskMoneyInput('125000')).toBe('1.250,00')
    expect(maskMoneyInput('5')).toBe('0,05')
    expect(maskMoneyInput('')).toBe('')
  })
  it('centavos evitam erro de ponto flutuante', () => {
    expect(toCents(0.1) + toCents(0.2)).toBe(30)
  })
})

describe('Datas (America/Sao_Paulo)', () => {
  it('coluna date não volta um dia', () => {
    expect(formatDate('2026-12-01')).toBe('01/12/2026')
  })
  it('timestamp é convertido para o fuso de São Paulo', () => {
    // 02:30 UTC = 23:30 do dia anterior em São Paulo (UTC-3)
    expect(formatDate('2026-12-20T02:30:00Z')).toBe('19/12/2026')
    expect(formatDateTime('2026-12-20T15:45:00Z')).toBe('20/12/2026 às 12:45')
  })
  it('converte DD/MM/AAAA e rejeita datas impossíveis', () => {
    expect(parseBRDate('29/02/2028')).toBe('2028-02-29')
    expect(parseBRDate('29/02/2027')).toBeNull()
    expect(parseBRDate('2027-01-01')).toBeNull()
  })
})
