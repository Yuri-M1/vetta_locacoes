// Gera os arquivos de marca (SVG + PNG do PWA) a partir da geometria do logotipo Vetta.
//
// A geometria foi medida sobre o quadro oficial de identidade visual
// (docs/marca/identidade-visual.png). Quando a Vetta fornecer o arquivo vetorial
// oficial (SVG/AI/PDF), substitua os arquivos em public/brand/ pelo original e
// remova este gerador — ver docs/marca/README.md.
//
// Uso: node scripts/gerar-marca.mjs
import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const OUT = path.resolve('public/brand')
const ICONS = path.resolve('public/icons')

const C = {
  navy: '#0A1522',
  panel: '#101F31',
  gold: '#C89A58',
  goldLight: '#EFC889',
  goldDark: '#A8763A',
  white: '#F4F6F8',
}

// ---------------------------------------------------------------------------
// Símbolo "V" com a lasca dourada (caixa 190 x 195)
// ---------------------------------------------------------------------------
const SYMBOL_W = 190
const SYMBOL_H = 195
const symbolBody = 'M0 17L43 17L86 143L112 64L169 38L111 195L60 195Z'
const symbolSliver = 'M148 0L190 0L181.3 23.6L130.8 46.6Z'

function gradientDef(id) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${SYMBOL_W}" y2="${SYMBOL_H}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${C.goldLight}"/>
      <stop offset="0.55" stop-color="${C.gold}"/>
      <stop offset="1" stop-color="${C.goldDark}"/>
    </linearGradient>`
}

function symbolPaths(fill) {
  return `<path d="${symbolBody}" fill="${fill}"/><path d="${symbolSliver}" fill="${fill}"/>`
}

// ---------------------------------------------------------------------------
// Wordmark VETTA (traço fino condensado) e GLOBAL (blocos), em coordenadas do quadro
// ---------------------------------------------------------------------------
const rect = (x, y, w, h) => `M${r(x)} ${r(y)}h${r(w)}v${r(h)}h${r(-w)}Z`
const r = (n) => Math.round(n * 100) / 100

const TOP = 238
const BASE = 325
const SW = 9.5 // espessura do traço

function letterV(x0, x1) {
  const mid = (x0 + x1) / 2
  return `M${x0} ${TOP}L${r(x0 + SW)} ${TOP}L${mid} ${BASE - 13}L${r(x1 - SW)} ${TOP}L${x1} ${TOP}L${r(mid + SW / 2)} ${BASE}L${r(mid - SW / 2)} ${BASE}Z`
}
function letterE(x0, x1) {
  const h = BASE - TOP
  return [
    rect(x0, TOP, SW, h),
    rect(x0, TOP, x1 - x0, SW),
    rect(x0, TOP + h / 2 - SW / 2, x1 - x0 - 4, SW),
    rect(x0, BASE - SW, x1 - x0, SW),
  ].join('')
}
function letterT(x0, x1) {
  const mid = (x0 + x1) / 2
  return rect(x0, TOP, x1 - x0, SW) + rect(mid - SW / 2, TOP, SW, BASE - TOP)
}
function letterA(x0, x1) {
  // Contorno externo + contraforma triangular (fill-rule evenodd)
  const mid = (x0 + x1) / 2
  const apexHalf = 5.5
  const slope = (mid - apexHalf - x0) / (BASE - TOP) // dx por unidade de y
  const xAt = (xBase, y) => xBase + slope * (BASE - y)
  const barTop = 291
  const barBottom = 300
  const innerL = x0 + SW
  const innerR = x1 - SW
  const apexY = BASE - (mid - innerL) / slope
  return [
    `M${x0} ${BASE}L${r(mid - apexHalf)} ${TOP}L${r(mid + apexHalf)} ${TOP}L${x1} ${BASE}`,
    `L${r(innerR)} ${BASE}L${r(2 * mid - xAt(innerL, barBottom))} ${barBottom}L${r(xAt(innerL, barBottom))} ${barBottom}L${r(innerL)} ${BASE}Z`,
    `M${r(xAt(innerL, barTop))} ${barTop}L${r(2 * mid - xAt(innerL, barTop))} ${barTop}L${r(mid)} ${r(apexY)}Z`,
  ].join('')
}

const wordVetta = [
  letterV(270, 318),
  letterE(356, 397),
  letterT(430, 475),
  letterT(510, 555),
].join('')
const wordVettaA = letterA(585, 642) // path separado: usa evenodd para a contraforma

// GLOBAL: glifos em blocos, 7,5 x 17, traço 1,8
const GY = 349
const GH = 17
const GS = 1.8
const GW = 7.5
const glyph = {
  G: (x) => rect(x, GY, GW, GS) + rect(x, GY, GS, GH) + rect(x, GY + GH - GS, GW, GS) + rect(x + GW - GS, GY + 8, GS, GH - 8) + rect(x + 4, GY + 8, GW - 4, GS),
  L: (x) => rect(x, GY, GS, GH) + rect(x, GY + GH - GS, GW - 1, GS),
  O: (x) => rect(x, GY, GW, GS) + rect(x, GY + GH - GS, GW, GS) + rect(x, GY, GS, GH) + rect(x + GW - GS, GY, GS, GH),
  B: (x) => rect(x, GY, GS, GH) + rect(x, GY, GW - 1, GS) + rect(x, GY + 7.6, GW - 0.5, GS) + rect(x, GY + GH - GS, GW, GS) + rect(x + GW - 1 - GS, GY, GS, 9.4) + rect(x + GW - GS, GY + 7.6, GS, GH - 7.6),
  A: (x) => rect(x, GY, GW, GS) + rect(x, GY + 8, GW, GS) + rect(x, GY, GS, GH) + rect(x + GW - GS, GY, GS, GH),
}
const wordGlobal = [
  glyph.G(270), glyph.L(343), glyph.O(416), glyph.B(489), glyph.A(562), glyph.L(636),
].join('')

// Símbolo pequeno do logo horizontal: escala 0,744 posicionado em (73, 206)
const SMALL = { x: 73, y: 206, s: 0.744 }
const VIEW = { x: 64, y: 197, w: 590, h: 178 }

function horizontalLogo({ wordColor, accent, gradId }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW.w} ${VIEW.h}" role="img" aria-label="Vetta Global">
  <defs>${gradientDef(gradId)}</defs>
  <g transform="translate(${-VIEW.x} ${-VIEW.y})">
    <g transform="translate(${SMALL.x} ${SMALL.y}) scale(${SMALL.s})">${symbolPaths(`url(#${gradId})`)}</g>
    <path fill="${wordColor}" d="${wordVetta}"/>
    <path fill="${wordColor}" fill-rule="evenodd" d="${wordVettaA}"/>
    <path fill="${accent}" d="${wordGlobal}"/>
  </g>
</svg>
`
}

function symbolSvg({ background, padding = 0, gradId = 'vg' } = {}) {
  const size = Math.max(SYMBOL_W, SYMBOL_H)
  const box = size + padding * 2
  const dx = padding + (size - SYMBOL_W) / 2
  const dy = padding + (size - SYMBOL_H) / 2
  const bg = background ? `<rect width="${box}" height="${box}" fill="${background}"/>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}" role="img" aria-label="Vetta">
  <defs>${gradientDef(gradId)}</defs>
  ${bg}<g transform="translate(${dx} ${dy})">${symbolPaths(`url(#${gradId})`)}</g>
</svg>
`
}

await fs.mkdir(OUT, { recursive: true })
await fs.mkdir(ICONS, { recursive: true })

const files = {
  'vetta-simbolo.svg': symbolSvg(),
  'vetta-logo-escuro.svg': horizontalLogo({ wordColor: C.white, accent: C.gold, gradId: 'vgd' }),
  'vetta-logo-claro.svg': horizontalLogo({ wordColor: C.navy, accent: C.goldDark, gradId: 'vgc' }),
}
for (const [name, svg] of Object.entries(files)) {
  await fs.writeFile(path.join(OUT, name), svg)
}

// Ícones do app (PWA / favicon / Apple)
const appIcon = symbolSvg({ background: C.navy, padding: 48 })
const maskable = symbolSvg({ background: C.navy, padding: 110 }) // zona segura de 80%
await fs.writeFile(path.resolve('src/app/icon.svg'), symbolSvg({ background: C.navy, padding: 30 }))
const pngs = [
  ['icon-192.png', appIcon, 192],
  ['icon-512.png', appIcon, 512],
  ['icon-maskable-512.png', maskable, 512],
  ['apple-touch-icon.png', appIcon, 180],
]
for (const [name, svg, size] of pngs) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(path.join(ICONS, name))
}
await sharp(Buffer.from(appIcon)).resize(180, 180).png().toFile(path.resolve('src/app/apple-icon.png'))
// Logo para PDFs (contratos, recibos): o pdfkit não desenha SVG.
await sharp(Buffer.from(files['vetta-logo-claro.svg']), { density: 300 }).resize({ width: 1180 }).png().toFile(path.join(OUT, 'vetta-logo-documento.png'))
// O mesmo PNG embutido em src/lib/pdf-logo.ts (no Cloudflare Workers o servidor não lê public/).
{
  const b64 = (await fs.readFile(path.join(OUT, 'vetta-logo-documento.png'))).toString('base64')
  const src = await fs.readFile(path.resolve('src/lib/pdf-logo.ts'), 'utf8')
  const lines = b64.match(/.{1,100}/g).map((l) => `  '${l}'`).join(',\n')
  await fs.writeFile(path.resolve('src/lib/pdf-logo.ts'), src.replace(/const LOGO_PNG_BASE64 = \[[\s\S]*?\]\.join\(''\)/, `const LOGO_PNG_BASE64 = [\n${lines},\n].join('')`))
}

// Prévia para conferência visual contra o quadro de identidade
const preview = `<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="420" viewBox="0 0 1180 420">
  <rect width="1180" height="420" fill="${C.navy}"/>
  <image href="data:image/svg+xml;base64,${Buffer.from(files['vetta-logo-escuro.svg']).toString('base64')}" x="20" y="20" width="${VIEW.w}" height="${VIEW.h}"/>
  <image href="data:image/svg+xml;base64,${Buffer.from(symbolSvg()).toString('base64')}" x="700" y="10" width="200" height="200"/>
  <rect x="0" y="220" width="1180" height="200" fill="#FFFFFF"/>
  <image href="data:image/svg+xml;base64,${Buffer.from(files['vetta-logo-claro.svg']).toString('base64')}" x="20" y="230" width="${VIEW.w}" height="${VIEW.h}"/>
</svg>`
const previewPath = process.argv[2]
if (previewPath) {
  await sharp(Buffer.from(preview)).png().toFile(previewPath)
  console.log('prévia:', previewPath)
}
console.log('Arquivos de marca gerados em public/brand, public/icons e src/app.')
