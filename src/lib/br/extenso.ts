// Valor monetário por extenso em português do Brasil (para recibos).

const UNITS = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze',
  'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const HUNDREDS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']

/** 0–999 por extenso ("" para zero). */
function upTo999(n: number): string {
  if (n === 0) return ''
  if (n === 100) return 'cem'
  const parts: string[] = []
  const h = Math.floor(n / 100)
  const rest = n % 100
  if (h) parts.push(HUNDREDS[h])
  if (rest) {
    if (rest < 20) parts.push(UNITS[rest])
    else {
      const t = Math.floor(rest / 10)
      const u = rest % 10
      parts.push(u ? `${TENS[t]} e ${UNITS[u]}` : TENS[t])
    }
  }
  return parts.join(' e ')
}

const SCALES: [singular: string, plural: string][] = [
  ['', ''],
  ['mil', 'mil'],
  ['milhão', 'milhões'],
  ['bilhão', 'bilhões'],
]

/** Inteiro (até 999 bilhões) por extenso. */
export function inteiroPorExtenso(value: number): string {
  let n = Math.floor(Math.abs(value))
  if (n === 0) return 'zero'
  const groups: number[] = []
  while (n > 0) {
    groups.push(n % 1000)
    n = Math.floor(n / 1000)
  }
  if (groups.length > SCALES.length) throw new RangeError('Valor muito alto para escrever por extenso.')

  const words: { text: string; group: number }[] = []
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i]
    if (!g) continue
    const [sing, plur] = SCALES[i]
    let text: string
    if (i === 1) text = g === 1 ? 'mil' : `${upTo999(g)} mil`
    else text = i === 0 ? upTo999(g) : `${upTo999(g)} ${g === 1 ? sing : plur}`
    words.push({ text, group: g })
  }
  // Conector "e" antes do último grupo quando ele é menor que 100 ou centena exata (ex.: "mil e duzentos").
  return words
    .map((w, idx) => {
      if (idx === 0) return w.text
      const last = idx === words.length - 1
      return last && (w.group < 100 || w.group % 100 === 0) ? `e ${w.text}` : w.text
    })
    .join(' ')
    .replace(/ (?=e )/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Ex.: 1250.5 → "mil duzentos e cinquenta reais e cinquenta centavos". */
export function valorPorExtenso(value: number): string {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Valor inválido.')
  const cents = Math.round(value * 100)
  const reais = Math.floor(cents / 100)
  const centavos = cents % 100
  const parts: string[] = []
  if (reais > 0) {
    const big = reais >= 1_000_000 && reais % 1_000_000 === 0
    parts.push(`${inteiroPorExtenso(reais)} ${big ? 'de ' : ''}${reais === 1 ? 'real' : 'reais'}`)
  }
  if (centavos > 0) parts.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`)
  if (!parts.length) return 'zero real'
  return parts.join(' e ')
}
