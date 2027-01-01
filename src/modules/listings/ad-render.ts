/**
 * Arte do anúncio (modelo fixo, sem IA): 1080 × 1350 px (4:5, o maior formato vertical do feed
 * do Instagram). Desenhada no navegador em <canvas> com a foto real do veículo e os valores
 * exatos do anúncio, exportada em JPEG (único formato de imagem aceito pela API do Instagram).
 */

export const AD_WIDTH = 1080
export const AD_HEIGHT = 1350

const C = {
  bg: '#0E1217',
  signal: '#F5B82E',
  text: '#F4F5F7',
  muted: '#AEB6C2',
  line: 'rgba(255, 255, 255, 0.22)',
  card: 'rgba(14, 18, 23, 0.78)',
}

export type AdArt = {
  companyName: string
  brand: string
  model: string
  year: string
  subtitle: string
  deposit: { main: string; sub: string | null }
  weekly: string
  costs: string[]
  cta: string
}

export type AdImage = CanvasImageSource & { width: number; height: number }

export type AdAssets = {
  photo: AdImage | null
  logo: AdImage | null
  /** Famílias CSS (ex.: "'Archivo', 'Archivo Fallback'"). */
  fonts: { display: string; body: string }
}

/** Enquadramento da foto: zoom (1 a 2,5) e deslocamento (-1 a 1) em cada eixo. */
export type AdFraming = { zoom: number; x: number; y: number }
export const DEFAULT_FRAMING: AdFraming = { zoom: 1, x: 0, y: 0 }

// Ícones no desenho do lucide (24 × 24, traço).
const ICONS = {
  card: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M2 10h20 M6 15h4',
  calendar: 'M8 2v4 M16 2v4 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M3 10h18 M8 14h.01 M12 14h.01 M16 14h.01 M8 18h.01 M12 18h.01',
  shield: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z M9 12l2 2 4-4',
  chevron: 'M9 18l6-6-6-6',
}

function font(weight: number, size: number, family: string) {
  return `${weight} ${Math.round(size)}px ${family}`
}

/** Maior tamanho (entre min e max) em que o texto cabe na largura. */
function fitSize(ctx: CanvasRenderingContext2D, text: string, weight: number, family: string, max: number, min: number, width: number) {
  ctx.font = font(weight, max, family)
  const w = ctx.measureText(text).width
  if (w <= width) return max
  return Math.max(min, Math.floor((max * width) / w))
}

/** Quebra em linhas pela largura (palavras inteiras; "R$" fica junto do valor). */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.replace(/R\$ /g, 'R$\u00a0').split(/ +/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width <= width || !line) line = test
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

/** Texto numa linha; se passar da largura mesmo no tamanho mínimo, é comprimido na horizontal. */
function fillFit(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number) {
  const w = ctx.measureText(text).width
  if (w <= width) {
    ctx.fillText(text, x, y)
    return
  }
  // A escala parte do ponto de ancoragem, então vale para qualquer textAlign.
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(width / w, 1)
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function icon(ctx: CanvasRenderingContext2D, path: string, x: number, y: number, size: number, color: string, lineWidth = 2) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 24, size / 24)
  ctx.strokeStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke(new Path2D(path))
  ctx.restore()
}

/** Desenha a imagem cobrindo a área (como object-fit: cover), com zoom e deslocamento. */
function drawCover(ctx: CanvasRenderingContext2D, img: AdImage, x: number, y: number, w: number, h: number, f: AdFraming) {
  const scale = Math.max(w / img.width, h / img.height) * Math.min(Math.max(f.zoom, 1), 2.5)
  const dw = img.width * scale
  const dh = img.height * scale
  const dx = x + (w - dw) / 2 + ((dw - w) / 2) * Math.max(-1, Math.min(1, f.x))
  const dy = y + (h - dh) / 2 + ((dh - h) / 2) * Math.max(-1, Math.min(1, f.y))
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(img, dx, dy, dw, dh)
  ctx.restore()
}

function fade(ctx: CanvasRenderingContext2D, y0: number, y1: number, from: number, to: number) {
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(0, `rgba(14, 18, 23, ${from})`)
  g.addColorStop(1, `rgba(14, 18, 23, ${to})`)
  ctx.fillStyle = g
  ctx.fillRect(0, Math.min(y0, y1), AD_WIDTH, Math.abs(y1 - y0))
}

export function drawAd(ctx: CanvasRenderingContext2D, art: AdArt, assets: AdAssets, framing: AdFraming = DEFAULT_FRAMING) {
  const { display, body } = assets.fonts
  ctx.save()
  ctx.textBaseline = 'alphabetic'

  // Fundo
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, AD_WIDTH, AD_HEIGHT)
  const glow = ctx.createRadialGradient(AD_WIDTH / 2, 720, 80, AD_WIDTH / 2, 720, 760)
  glow.addColorStop(0, 'rgba(245, 184, 46, 0.10)')
  glow.addColorStop(1, 'rgba(245, 184, 46, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, AD_WIDTH, AD_HEIGHT)

  // Foto do veículo (faixa central), com as bordas se fundindo ao fundo.
  const PHOTO_Y = 330
  const PHOTO_H = 760
  if (assets.photo) {
    drawCover(ctx, assets.photo, 0, PHOTO_Y, AD_WIDTH, PHOTO_H, framing)
    fade(ctx, PHOTO_Y, PHOTO_Y + 200, 1, 0)
    fade(ctx, PHOTO_Y + PHOTO_H - 300, PHOTO_Y + PHOTO_H, 0, 1)
    // Laterais levemente escurecidas
    const side = ctx.createLinearGradient(0, 0, AD_WIDTH, 0)
    side.addColorStop(0, 'rgba(14, 18, 23, 0.35)')
    side.addColorStop(0.18, 'rgba(14, 18, 23, 0)')
    side.addColorStop(0.82, 'rgba(14, 18, 23, 0)')
    side.addColorStop(1, 'rgba(14, 18, 23, 0.35)')
    ctx.fillStyle = side
    ctx.fillRect(0, PHOTO_Y, AD_WIDTH, PHOTO_H)
  } else {
    ctx.textAlign = 'center'
    ctx.fillStyle = C.muted
    ctx.font = font(500, 34, body)
    ctx.fillText('Escolha uma foto do veículo', AD_WIDTH / 2, PHOTO_Y + PHOTO_H / 2)
  }

  // Cabeçalho: logotipo da locadora (ou o nome)
  ctx.textAlign = 'center'
  if (assets.logo) {
    const maxW = 440
    const maxH = 118
    const s = Math.min(maxW / assets.logo.width, maxH / assets.logo.height)
    const w = assets.logo.width * s
    const h = assets.logo.height * s
    ctx.drawImage(assets.logo, (AD_WIDTH - w) / 2, 40 + (maxH - h) / 2, w, h)
  } else {
    const name = art.companyName.toUpperCase()
    const size = fitSize(ctx, name, 700, display, 58, 30, 900)
    ctx.font = font(700, size, display)
    ctx.fillStyle = C.text
    fillFit(ctx, name, AD_WIDTH / 2, 118, 900)
    ctx.strokeStyle = C.signal
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(AD_WIDTH / 2 - 60, 146)
    ctx.lineTo(AD_WIDTH / 2 + 60, 146)
    ctx.stroke()
  }

  // Título: marca em branco, modelo na cor de destaque
  const brand = art.brand.trim()
  const model = art.model.trim()
  const titleText = `${brand} ${model}`
  const titleSize = fitSize(ctx, titleText, 700, display, 118, 64, 980)
  ctx.font = font(700, titleSize, display)
  const brandW = ctx.measureText(`${brand} `).width
  const totalW = ctx.measureText(titleText).width
  const squeeze = Math.min(1, 980 / totalW)
  ctx.save()
  ctx.translate(AD_WIDTH / 2, 262)
  ctx.scale(squeeze, 1)
  ctx.textAlign = 'left'
  ctx.fillStyle = C.text
  ctx.fillText(`${brand} `, -totalW / 2, 0)
  ctx.fillStyle = C.signal
  ctx.fillText(model, -totalW / 2 + brandW, 0)
  ctx.restore()

  // Ano (selo) + subtítulo
  ctx.textAlign = 'left'
  const yearSize = 34
  ctx.font = font(700, yearSize, display)
  const yearW = ctx.measureText(art.year).width + 36
  const subSize = fitSize(ctx, art.subtitle, 500, body, 40, 26, 960 - yearW - 20)
  ctx.font = font(500, subSize, body)
  const subW = Math.min(ctx.measureText(art.subtitle).width, 960 - yearW - 20)
  const rowW = yearW + 20 + subW
  const rowX = (AD_WIDTH - rowW) / 2
  ctx.fillStyle = C.signal
  roundRect(ctx, rowX, 296, yearW, 52, 26)
  ctx.fill()
  ctx.fillStyle = C.bg
  ctx.font = font(700, yearSize, display)
  ctx.fillText(art.year, rowX + 18, 334)
  ctx.fillStyle = C.text
  ctx.font = font(500, subSize, body)
  fillFit(ctx, art.subtitle, rowX + yearW + 20, 334, subW)

  // Quadro com caução, semana e manutenção/seguro
  const CARD = { x: 40, y: 1036, w: 1000, h: 190 }
  ctx.fillStyle = C.card
  roundRect(ctx, CARD.x, CARD.y, CARD.w, CARD.h, 28)
  ctx.fill()
  ctx.strokeStyle = C.line
  ctx.lineWidth = 2
  ctx.stroke()
  const colW = CARD.w / 3
  for (let i = 1; i < 3; i++) {
    ctx.beginPath()
    ctx.moveTo(CARD.x + colW * i, CARD.y + 34)
    ctx.lineTo(CARD.x + colW * i, CARD.y + CARD.h - 34)
    ctx.stroke()
  }
  const textW = colW - 92 - 18

  /** Coluna: ícone à esquerda e bloco de linhas centralizado na vertical. */
  const column = (i: number, path: string, lines: { text: string; weight: number; size: number; min: number; color: string; family: string; gap: number }[]) => {
    const x = CARD.x + colW * i
    icon(ctx, path, x + 26, CARD.y + CARD.h / 2 - 25, 50, C.signal, 1.9)
    const laid = lines.flatMap((l) => {
      ctx.font = font(l.weight, l.size, l.family)
      const parts = ctx.measureText(l.text).width <= textW ? [l.text] : wrap(ctx, l.text, textW)
      const size = parts.length > 2 ? l.min : l.size
      ctx.font = font(l.weight, size, l.family)
      return parts.map((text) => ({ ...l, text, size: fitSize(ctx, text, l.weight, l.family, size, l.min, textW) }))
    })
    const heights = laid.map((l) => l.size * 1.14 + l.gap)
    const total = heights.reduce((a, b) => a + b, 0)
    let y = CARD.y + (CARD.h - total) / 2
    ctx.textAlign = 'left'
    laid.forEach((l, k) => {
      y += l.size * 1.0 + l.gap
      ctx.font = font(l.weight, l.size, l.family)
      ctx.fillStyle = l.color
      fillFit(ctx, l.text, x + 92, y, textW)
      y += heights[k] - l.size * 1.0 - l.gap
    })
  }

  const label = (text: string) => ({ text, weight: 500, size: 28, min: 22, color: C.muted, family: body, gap: 0 })
  const value = (text: string) => ({ text, weight: 700, size: 46, min: 30, color: C.text, family: display, gap: 6 })
  const small = (text: string) => ({ text, weight: 500, size: 24, min: 19, color: C.muted, family: body, gap: 4 })

  column(0, ICONS.card, [label('Caução:'), value(art.deposit.main), ...(art.deposit.sub ? [small(art.deposit.sub)] : [])])
  column(1, ICONS.calendar, [label('Semana:'), value(art.weekly)])
  column(2, ICONS.shield, art.costs.map((t, k) => ({ text: t, weight: 500, size: art.costs.length > 1 ? 26 : 28, min: 20, color: C.text, family: body, gap: k ? 6 : 0 })))

  // Botão de contato
  const ctaSize = fitSize(ctx, art.cta, 700, display, 42, 28, 720)
  ctx.font = font(700, ctaSize, display)
  const ctaTextW = Math.min(ctx.measureText(art.cta).width, 720)
  const btnW = Math.max(520, ctaTextW + 150)
  const btnH = 82
  const btnX = (AD_WIDTH - btnW) / 2
  const btnY = 1250
  ctx.strokeStyle = 'rgba(245, 184, 46, 0.55)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(70, btnY + btnH / 2)
  ctx.lineTo(btnX - 28, btnY + btnH / 2)
  ctx.moveTo(btnX + btnW + 28, btnY + btnH / 2)
  ctx.lineTo(AD_WIDTH - 70, btnY + btnH / 2)
  ctx.stroke()
  ctx.fillStyle = C.signal
  roundRect(ctx, btnX, btnY, btnW, btnH, btnH / 2)
  ctx.fill()
  ctx.fillStyle = C.bg
  ctx.textAlign = 'left'
  const textX = btnX + (btnW - ctaTextW - 44) / 2
  fillFit(ctx, art.cta, textX, btnY + btnH / 2 + ctaSize * 0.36, ctaTextW)
  icon(ctx, ICONS.chevron, textX + ctaTextW + 14, btnY + btnH / 2 - 15, 30, C.bg, 3)

  ctx.restore()
}
