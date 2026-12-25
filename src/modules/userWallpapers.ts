import { storageManager } from '@/utils/StorageManager'
import type { WallpaperEntry, WallpaperCategory, WallpaperTheme } from '@/modules/wallpaper'

/**
 * The user's own wallpapers (Anime, Samurai, Cars, …).
 * Images are resized, stored in IndexedDB on THIS device, and never uploaded anywhere.
 */

interface Record_ {
  id:       string
  name?:    string
  category?: WallpaperCategory
  theme?:   WallpaperTheme
  dataUrl:  string
  thumb?:   string
  created?: number
}

const STORE = 'wallpapers' as const
export const UPLOAD_CATEGORIES: WallpaperCategory[] = ['anime', 'samurai', 'cars', 'ethereal', 'space', 'art']

let cache: WallpaperEntry[] | null = null

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not read that image'))
    img.src = src
  })
}

function draw(img: HTMLImageElement, maxW: number): HTMLCanvasElement {
  const scale = Math.min(1, maxW / img.naturalWidth)
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * scale))
  c.height = Math.max(1, Math.round(img.naturalHeight * scale))
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return c
}

function meanLuma(img: HTMLImageElement): number {
  const c = document.createElement('canvas'); c.width = 32; c.height = 20
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, 32, 20)
  const d = ctx.getImageData(0, 0, 32, 20).data
  let s = 0
  for (let i = 0; i < d.length; i += 4) s += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255
  return s / (d.length / 4)
}

function toEntry(r: Record_): WallpaperEntry {
  const theme: WallpaperTheme = r.theme ?? 'dark'
  const dark = theme === 'dark'
  return {
    id: r.id,
    name: r.name || 'My upload',
    background: `url("${r.dataUrl}") center/cover no-repeat`,
    thumb: r.thumb || r.dataUrl,
    palette: dark
      ? { primary: '#8b7dff', secondary: '#b4a7ff', glow: 'rgba(139,125,255,0.28)', isDark: true }
      : { primary: '#6d28d9', secondary: '#7c3aed', glow: 'rgba(109,40,217,0.22)', isDark: false },
    type: 'custom',
    theme,
    category: r.category ?? 'art',
  }
}

export const userWallpapers = {
  async list(): Promise<WallpaperEntry[]> {
    if (cache) return cache
    let rows: Record_[] = []
    try { rows = await storageManager.idbGetAll<Record_>(STORE) } catch { rows = [] }
    cache = rows
      .filter(r => r?.dataUrl)
      .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
      .map(toEntry)
    return cache
  },

  async get(id: string): Promise<WallpaperEntry | null> {
    if (cache) return cache.find(e => e.id === id) ?? null
    const row = await storageManager.idbGet<Record_>(STORE, id).catch(() => undefined)      // only this one: the others can be large
    return row?.dataUrl ? toEntry(row) : null
  },

  /** Resize + store one image. Returns the new entry. */
  async add(file: File, category: WallpaperCategory): Promise<WallpaperEntry> {
    if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not an image`)
    const objectUrl = URL.createObjectURL(file)
    try {
      const img = await loadImage(objectUrl)
      const main = draw(img, 2560).toDataURL('image/jpeg', 0.86)
      const thumb = draw(img, 480).toDataURL('image/jpeg', 0.72)
      const theme: WallpaperTheme = meanLuma(img) < 0.5 ? 'dark' : 'light'
      const rec: Record_ = {
        id: `u_${crypto.randomUUID()}`,
        name: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 40) || 'My upload',
        category, theme, dataUrl: main, thumb, created: Date.now(),
      }
      await storageManager.idbPut(STORE, rec)
      cache = null
      return toEntry(rec)
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  },

  /** Deletes it and returns the way back. */
  async remove(id: string): Promise<() => Promise<void>> {
    const row = await storageManager.idbGet<Record_>(STORE, id)
    await storageManager.idbDelete(STORE, id)
    cache = null
    return async () => { if (row) { await storageManager.idbPut(STORE, row); cache = null } }
  },
}
