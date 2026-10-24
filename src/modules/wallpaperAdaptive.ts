import { eventBus } from '@/utils/EventBus'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import { themeEngine } from './themeEngine'
import type { WallpaperEntry } from './wallpaper'

/**
 * Adaptive shadow system.
 *
 * Measures the active wallpaper (brightness, busyness, average colour) and publishes
 * CSS variables so scrims, text shadows and panel shadows always keep the UI readable
 * and beautiful — on a white beach photo as well as on a near-black gradient.
 */

interface Profile {
  lum:   number   // 0 (black) – 1 (white): mean luminance of the hero area
  busy:  number   // 0 (flat) – 1 (very detailed / high contrast)
  rgb:   [number, number, number]   // average colour
}

const CACHE_KEY = 'scopiel_wallpaper_profile'
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const luma = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255

function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace('#', '').match(/.{2}/g)
  return m ? [parseInt(m[0], 16), parseInt(m[1], 16), parseInt(m[2], 16)] : [60, 60, 90]
}

function measure(img: HTMLImageElement): Profile {
  const W = 64, H = 40
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, W, H)
  const { data } = ctx.getImageData(0, 0, W, H)

  let sumL = 0, n = 0, r = 0, g = 0, b = 0
  const lums: number[] = []
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      const l = luma(data[i], data[i + 1], data[i + 2])
      r += data[i]; g += data[i + 1]; b += data[i + 2]
      // Weight the central hero region (where text lives) higher
      const cx = Math.abs(x / W - 0.5), cy = Math.abs(y / H - 0.46)
      const w = cx < 0.28 && cy < 0.30 ? 3 : 1
      sumL += l * w; n += w
      lums.push(l)
    }
  }
  const mean = lums.reduce((a, v) => a + v, 0) / lums.length
  const variance = lums.reduce((a, v) => a + (v - mean) ** 2, 0) / lums.length
  const px = W * H
  return {
    lum: sumL / n,
    busy: clamp(Math.sqrt(variance) * 3.2, 0, 1),
    rgb: [Math.round(r / px), Math.round(g / px), Math.round(b / px)],
  }
}

class WallpaperAdaptive {
  private token = 0

  init(entry: WallpaperEntry): void {
    this.apply(entry)
    eventBus.on('wallpaper:changed', () => {
      // wallpaperModule.getCurrent() is the source of truth; re-read lazily
      import('./wallpaper').then(m => this.apply(m.wallpaperModule.getCurrent())).catch(() => {})
    })
    eventBus.on('theme:changed', () => this.publish(this.last))
  }

  /** Bright wallpaper → light theme (dark text); dark wallpaper → dark theme (white text). Dead-zone keeps the preset's own hint. */
  private decide(p: Profile, hint: boolean): void {
    const dark = p.lum > 0.56 ? false : p.lum < 0.46 ? true : hint
    themeEngine.setMeasuredDark(dark)
  }

  private last: Profile = { lum: 0.2, busy: 0.2, rgb: [30, 30, 60] }

  apply(entry: WallpaperEntry): void {
    const my = ++this.token
    const url = entry.background.match(/url\(["']?(.+?)["']?\)/)?.[1]

    // Gradients / offline presets: derive from palette (instant, no image work)
    if (!url) {
      const base = hexToRgb(entry.palette.primary)
      this.last = { lum: entry.palette.isDark ? 0.14 : 0.82, busy: 0.12, rgb: base }
      this.decide(this.last, entry.palette.isDark)
      this.publish(this.last)
      return
    }

    const cacheable = !url.startsWith('data:')
    const cached = cacheable ? (storageManager.get<Record<string, Profile>>(CACHE_KEY) ?? {}) : {}
    if (cached[url]) { this.last = cached[url]; this.decide(this.last, entry.palette.isDark); this.publish(this.last) }
    else {
      // Provisional values from the palette so there is no flash of unreadable UI
      this.last = { lum: entry.palette.isDark ? 0.3 : 0.7, busy: 0.4, rgb: hexToRgb(entry.palette.primary) }
      this.publish(this.last)
    }

    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (my !== this.token) return
      try {
        const p = measure(img)
        this.last = p
        this.decide(p, entry.palette.isDark)
        this.publish(p)
        saveLqip(entry.id, img)
        if (cacheable) {
          const store = storageManager.get<Record<string, Profile>>(CACHE_KEY) ?? {}
          const keys = Object.keys(store)
          if (keys.length > 30) delete store[keys[0]]
          store[url] = p
          storageManager.set(CACHE_KEY, store)
        }
      } catch (e) {
        logger.debug('WallpaperAdaptive', 'canvas tainted — keeping palette estimate', e)
      }
    }
    img.src = url
  }

  private publish(p: Profile): void {
    const root = document.documentElement.style
    const lightUI = document.documentElement.dataset.theme === 'light'

    // Scrim strength: dark UI needs a dark veil on bright/busy photos; light UI the opposite.
    const darkScrim  = clamp(0.14 + p.lum * 0.50 + p.busy * 0.18, 0.16, 0.66)
    const lightScrim = clamp(0.10 + (1 - p.lum) * 0.46 + p.busy * 0.16, 0.12, 0.60)
    const scrim = lightUI ? lightScrim : darkScrim

    // Text shadow depth rises with brightness + detail (layered: contact → soft → ambient)
    const depth = clamp(0.30 + p.lum * 0.45 + p.busy * 0.25, 0.30, 1)
    const sh = lightUI ? '255,255,255' : '0,0,0'

    // Shadow colour: wallpaper average, darkened — shadows that belong to the scene
    const [r, g, b] = p.rgb.map(v => Math.round(v * 0.22))

    root.setProperty('--wp-lum',  p.lum.toFixed(3))
    root.setProperty('--wp-busy', p.busy.toFixed(3))
    root.setProperty('--wp-scrim', scrim.toFixed(3))
    root.setProperty('--wp-scrim-soft', (scrim * 0.55).toFixed(3))
    root.setProperty('--wp-shadow-rgb', `${r}, ${g}, ${b}`)
    root.setProperty('--text-shadow',
      `0 1px 1px rgba(${sh},${(0.35 * depth).toFixed(2)}), ` +
      `0 3px 14px rgba(${sh},${(0.38 * depth).toFixed(2)}), ` +
      `0 10px 44px rgba(${sh},${(0.42 * depth).toFixed(2)})`)
    root.setProperty('--shadow-depth', depth.toFixed(2))
  }
}

export const wallpaperAdaptive = new WallpaperAdaptive()


/** A ~2 KB blurred thumbnail, keyed by wallpaper id, used by boot.js for an instant first paint. */
function saveLqip(id: string, img: HTMLImageElement): void {
  try {
    const c = document.createElement('canvas')
    c.width = 64; c.height = 40
    c.getContext('2d')!.drawImage(img, 0, 0, 64, 40)
    const data = c.toDataURL('image/jpeg', 0.5)
    const map = JSON.parse(localStorage.getItem('scopiel_lqip') || '{}') as Record<string, string>
    map[id] = data
    const keys = Object.keys(map)
    if (keys.length > 12) delete map[keys[0]]
    localStorage.setItem('scopiel_lqip', JSON.stringify(map))
    // This is the wallpaper on screen right now — make it the boot preview too.
    localStorage.setItem('scopiel_boot_bg', `url("${data}") center/cover no-repeat`)
  } catch { /* tainted canvas or storage full: fine, just no preview */ }
}
