// Gera os arquivos de marca do Rodatrampo (SVG + PNG do PWA + logo dos PDFs).
//
// Símbolo: uma roda em movimento (aro, cubo e cinco raios, com traços de velocidade).
// Logotipo: símbolo + "rodatrampo" em Archivo ExtraBold (fonte livre, SIL OFL), com "roda" na cor
// sinal e "trampo" na cor do texto. As letras viram contornos (paths), então os SVGs não dependem
// de fonte instalada.
//
// A fonte vem do cache do build do Next (rode `pnpm build` antes) ou de MARCA_FONTE=<arquivo .woff2/.ttf>.
// Uso: node scripts/gerar-marca.mjs [prévia.png]
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import sharp from 'sharp'

const require = createRequire(import.meta.url)
const fontkit = createRequire(require.resolve('pdfkit'))('fontkit')

const OUT = path.resolve('public/brand')
const ICONS = path.resolve('public/icons')

const C = {
  asphalt: '#0E1217', // Asfalto — fundo
  signal: '#F5B82E', // Sinal — cor da marca
  signalDark: '#C48A0A', // sinal sobre fundo claro (documentos)
  white: '#F3F5F7',
}

// ---------------------------------------------------------------------------
// Fonte (Archivo variável, peso 800)
// ---------------------------------------------------------------------------
async function loadFont() {
  const candidates = []
  if (process.env.MARCA_FONTE) candidates.push(path.resolve(process.env.MARCA_FONTE))
  const media = path.resolve('.next/static/media')
  try {
    for (const f of await fs.readdir(media)) if (/\.(woff2|ttf)$/.test(f)) candidates.push(path.join(media, f))
  } catch {}
  for (const file of candidates) {
    try {
      const font = fontkit.openSync(file)
      if (/^Archivo( |$)/.test(font.familyName) && font.variationAxes?.wght && [...'rodatramp'].every((ch) => font.glyphForCodePoint(ch.codePointAt(0)).id)) {
        return font.getVariation({ wght: 800 })
      }
    } catch {}
  }
  throw new Error('Fonte Archivo não encontrada: rode `pnpm build` antes ou informe MARCA_FONTE=<arquivo>.')
}

const r = (n) => Math.round(n * 100) / 100

/** Contorno do texto em coordenadas SVG (y para baixo), a partir da linha de base em (x, y). */
function textPath(font, text, size, x, y, tracking = 0) {
  const scale = size / font.unitsPerEm
  const run = font.layout(text)
  let cursor = x
  const parts = []
  run.glyphs.forEach((glyph, i) => {
    parts.push(glyph.path.scale(scale, -scale).translate(cursor, y).toSVG())
    cursor += run.positions[i].xAdvance * scale + tracking
  })
  return { d: parts.join(''), width: cursor - tracking - x }
}

// ---------------------------------------------------------------------------
// Símbolo (caixa 120 x 100): roda com cinco raios e traços de velocidade à esquerda
// ---------------------------------------------------------------------------
const SYMBOL_W = 120
const SYMBOL_H = 100
const CX = 74
const CY = 50
const R_OUT = 40
const R_IN = 27
const R_HUB = 8.5

function circle(cx, cy, rad) {
  return `M${cx - rad} ${cy}a${rad} ${rad} 0 1 0 ${rad * 2} 0a${rad} ${rad} 0 1 0 ${-rad * 2} 0Z`
}
function spoke(angleDeg) {
  // Retângulo do cubo até o aro, girado em torno do centro.
  const a = (angleDeg * Math.PI) / 180
  const w = 5
  const from = R_HUB - 2
  const to = R_IN + 2
  const pt = (d, o) => [CX + Math.cos(a) * d - Math.sin(a) * o, CY + Math.sin(a) * d + Math.cos(a) * o]
  const [p1, p2, p3, p4] = [pt(from, -w / 2), pt(to, -w / 2), pt(to, w / 2), pt(from, w / 2)]
  return `M${r(p1[0])} ${r(p1[1])}L${r(p2[0])} ${r(p2[1])}L${r(p3[0])} ${r(p3[1])}L${r(p4[0])} ${r(p4[1])}Z`
}
function bar(x0, x1, cy, h = 8) {
  const rad = h / 2
  return `M${x0 + rad} ${cy - rad}H${x1 - rad}a${rad} ${rad} 0 0 1 0 ${h}H${x0 + rad}a${rad} ${rad} 0 0 1 0 ${-h}Z`
}

const wheelRing = `${circle(CX, CY, R_OUT)}${circle(CX, CY, R_IN)}` // evenodd: aro
const wheelHub = circle(CX, CY, R_HUB)
const wheelSpokes = [0, 1, 2, 3, 4].map((i) => spoke(-90 + i * 72)).join('')
const speed = [bar(6, 28, 32), bar(0, 28, 50), bar(12, 28, 68)].join('')

function symbolGroup(color) {
  // Cubo e raios em paths separados: sentidos de desenho diferentes não abrem buracos na sobreposição.
  return `<path d="${wheelRing}" fill="${color}" fill-rule="evenodd"/><path d="${wheelSpokes}" fill="${color}"/>`
    + `<path d="${wheelHub}" fill="${color}"/><path d="${speed}" fill="${color}"/>`
}

function symbolSvg({ background, padding = 0, color = C.signal, rounded = 0 } = {}) {
  if (!background) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SYMBOL_W} ${SYMBOL_H}" role="img" aria-label="Rodatrampo">${symbolGroup(color)}</svg>\n`
  }
  const size = Math.max(SYMBOL_W, SYMBOL_H) + padding * 2
  const ox = (size - SYMBOL_W) / 2
  const oy = (size - SYMBOL_H) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="Rodatrampo">`
    + `<rect width="${size}" height="${size}" rx="${rounded}" fill="${background}"/>`
    + `<g transform="translate(${r(ox)} ${r(oy)})">${symbolGroup(color)}</g></svg>\n`
}

// ---------------------------------------------------------------------------
// Logotipo horizontal: símbolo + "roda" (sinal) "trampo" (texto)
// ---------------------------------------------------------------------------
function horizontalLogo(font, { word, accent }) {
  const size = 84
  const baseline = 71
  const x0 = SYMBOL_W + 14
  const tracking = -1.2
  const roda = textPath(font, 'roda', size, x0, baseline, tracking)
  const trampo = textPath(font, 'trampo', size, x0 + roda.width + tracking, baseline, tracking)
  const width = Math.ceil(x0 + roda.width + tracking + trampo.width + 4)
  return {
    width,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${SYMBOL_H}" role="img" aria-label="Rodatrampo">`
      + symbolGroup(accent)
      + `<path d="${roda.d}" fill="${accent}"/><path d="${trampo.d}" fill="${word}"/></svg>\n`,
  }
}

// ---------------------------------------------------------------------------
const font = await loadFont()
await fs.mkdir(OUT, { recursive: true })
await fs.mkdir(ICONS, { recursive: true })

const dark = horizontalLogo(font, { word: C.white, accent: C.signal })
const light = horizontalLogo(font, { word: C.asphalt, accent: C.signalDark })
const files = {
  'rodatrampo-simbolo.svg': symbolSvg(),
  'rodatrampo-logo-escuro.svg': dark.svg,
  'rodatrampo-logo-claro.svg': light.svg,
}
for (const [name, svg] of Object.entries(files)) await fs.writeFile(path.join(OUT, name), svg)

// Ícones do app (PWA / favicon / Apple): roda amarela sobre o asfalto.
const appIcon = symbolSvg({ background: C.asphalt, padding: 34 })
const maskable = symbolSvg({ background: C.asphalt, padding: 46 }) // símbolo dentro da zona segura (círculo de 80%)
await fs.writeFile(path.resolve('src/app/icon.svg'), symbolSvg({ background: C.asphalt, padding: 14, rounded: 28 }))
for (const [name, svg, size] of [
  ['icon-192.png', appIcon, 192],
  ['icon-512.png', appIcon, 512],
  ['icon-maskable-512.png', maskable, 512],
  ['apple-touch-icon.png', appIcon, 180],
]) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(path.join(ICONS, name))
}
await sharp(Buffer.from(appIcon)).resize(180, 180).png().toFile(path.resolve('src/app/apple-icon.png'))

// Logo para PDFs e e-mails (o pdfkit não desenha SVG), também embutido em src/lib/pdf-logo.ts
// (no Cloudflare Workers o servidor não lê public/).
const docPng = path.join(OUT, 'rodatrampo-logo-documento.png')
await sharp(Buffer.from(light.svg), { density: 300 }).resize({ width: 1180 }).png().toFile(docPng)
{
  const b64 = (await fs.readFile(docPng)).toString('base64')
  const file = path.resolve('src/lib/pdf-logo.ts')
  const src = await fs.readFile(file, 'utf8')
  const lines = b64.match(/.{1,100}/g).map((l) => `  '${l}'`).join(',\n')
  const before = src.split('const LOGO_PNG_BASE64 = [')[0]
  const after = src.split("].join('')").slice(1).join("].join('')")
  await fs.writeFile(file, `${before}const LOGO_PNG_BASE64 = [\n${lines},\n].join('')${after}`)
}

// Logo dos e-mails do Supabase Auth (fundo asfalto): PNG, porque os leitores de e-mail não exibem SVG.
await sharp(Buffer.from(dark.svg), { density: 300 }).resize({ width: 560 }).png().toFile(path.join(OUT, 'rodatrampo-logo-email.png'))

// Prévia para conferência visual
const previewPath = process.argv[2]
if (previewPath) {
  const embed = (svg, x, y, w, h) => `<image href="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" x="${x}" y="${y}" width="${w}" height="${h}"/>`
  const W = 1300
  const preview = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="560" viewBox="0 0 ${W} 560">
  <rect width="${W}" height="280" fill="${C.asphalt}"/>
  ${embed(dark.svg, 40, 60, dark.width * 1.6, SYMBOL_H * 1.6)}
  ${embed(appIcon, 1040, 40, 200, 200)}
  <rect y="280" width="${W}" height="280" fill="#FFFFFF"/>
  ${embed(light.svg, 40, 340, light.width * 1.6, SYMBOL_H * 1.6)}
  ${embed(appIcon, 1000, 330, 32, 32)}${embed(appIcon, 1050, 330, 64, 64)}${embed(maskable, 1140, 330, 120, 120)}
</svg>`
  await sharp(Buffer.from(preview)).png().toFile(previewPath)
  console.log('prévia:', previewPath)
}
console.log('Arquivos de marca gerados em public/brand, public/icons, src/app e src/lib/pdf-logo.ts.')
