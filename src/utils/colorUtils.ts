import type { ColorPalette } from '@/types'

const DEFAULT_PALETTE: ColorPalette = {
  primary:   '#7c6eff',
  secondary: '#a78bfa',
  glow:      'rgba(124,110,255,0.25)',
  isDark:    true,
}

export function extractPalette(img: HTMLImageElement): ColorPalette {
  try {
    const canvas = document.createElement('canvas')
    const ctx    = canvas.getContext('2d')
    if (!ctx) return DEFAULT_PALETTE

    const SIZE = 64
    canvas.width  = SIZE
    canvas.height = SIZE
    ctx.drawImage(img, 0, 0, SIZE, SIZE)

    const data  = ctx.getImageData(0, 0, SIZE, SIZE).data
    let r = 0, g = 0, b = 0, n = 0

    for (let i = 0; i < data.length; i += 16) {
      r += data[i]; g += data[i + 1]; b += data[i + 2]
      n++
    }

    r = Math.round(r / n)
    g = Math.round(g / n)
    b = Math.round(b / n)

    const lum    = relativeLuminance(r, g, b)
    const isDark = lum < 0.35

    const [h, s] = rgbToHsl(r, g, b)
    const primary   = hslToHex(h, Math.min(s + 20, 100), isDark ? 65 : 45)
    const secondary = hslToHex((h + 30) % 360, Math.min(s + 10, 100), isDark ? 75 : 55)
    const [pr, pg, pb] = hexToRgb(primary)
    const glow = `rgba(${pr},${pg},${pb},${isDark ? 0.3 : 0.2})`

    return { primary, secondary, glow, isDark }
  } catch {
    return DEFAULT_PALETTE
  }
}

export function relativeLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const n = c / 255
    return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** Pick the text colour (dark or white) with the best contrast on an accent background. */
export function onAccentColor(hex: string): string {
  const m = hex.replace('#', '').match(/.{2}/g)
  if (!m) return '#fff'
  const [r, g, b] = m.map(v => {
    const c = parseInt(v, 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b
  // contrast vs white = 1.05/(L+.05); vs near-black = (L+.05)/.05 → switch where they are equal (~0.18)
  return L > 0.18 ? '#0b1020' : '#ffffff'
}

export function applyPalette(palette: ColorPalette): void {
  const root = document.documentElement
  root.style.setProperty('--color-on-accent', onAccentColor(palette.primary))
  root.style.setProperty('--color-accent-primary',   palette.primary)
  root.style.setProperty('--color-accent-secondary', palette.secondary)
  root.style.setProperty('--color-accent-glow',      palette.glow)
  root.setAttribute('data-theme', palette.isDark ? 'dark' : 'light')
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  let h = 0, s = 0
  const l = (max + min) / 2

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break
      case g: h = ((b - r) / d + 2) / 6; break
      case b: h = ((r - g) / d + 4) / 6; break
    }
  }

  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)]
}

function hslToHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)))
      .toString(16).padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0]
}
