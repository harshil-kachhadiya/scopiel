import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import { eventBus } from '@/utils/EventBus'
import type { ColorPalette } from '@/types'

export type WallpaperTheme    = 'dark' | 'light'
export type WallpaperCategory = 'gradient' | 'nature' | 'space' | 'city' | 'abstract' | 'art'

export interface WallpaperEntry {
  id:         string
  name:       string
  background: string        // CSS value for gradient OR img url()
  thumb:      string        // thumbnail URL (small, for picker preview)
  palette:    ColorPalette
  type:       'preset' | 'custom'
  theme:      WallpaperTheme
  category:   WallpaperCategory
}

// ─── Unsplash image helper ────────────────────────────────────────────────────
const US = (id: string, w = 1920, q = 80) =>
  `https://images.unsplash.com/photo-${id}?w=${w}&q=${q}&fit=crop&auto=format`

const DARK  = (primary: string, secondary: string, glow: string): ColorPalette =>
  ({ primary, secondary, glow, isDark: true })
const LIGHT = (primary: string, secondary: string, glow: string): ColorPalette =>
  ({ primary, secondary, glow, isDark: false })

// ─── Curated wallpapers ───────────────────────────────────────────────────────
export const PRESETS: WallpaperEntry[] = [

  // ── Dark ─────────────────────────────────────────────────────────────────

  {
    id: 'galaxy', name: 'Galaxy',
    background: `url("${US('1419242902214-272b3f66ee7a')}") center/cover`,
    thumb:      US('1419242902214-272b3f66ee7a', 400, 65),
    palette:    DARK('#a78bfa','#c4b5fd','rgba(167,139,250,0.28)'),
    type: 'preset', theme: 'dark', category: 'space',
  },
  {
    id: 'space-nebula', name: 'Nebula',
    background: `url("${US('1451187580459-43490279c0fa')}") center/cover`,
    thumb:      US('1451187580459-43490279c0fa', 400, 65),
    palette:    DARK('#60a5fa','#93c5fd','rgba(96,165,250,0.28)'),
    type: 'preset', theme: 'dark', category: 'space',
  },
  {
    id: 'night-forest', name: 'Night Forest',
    background: `url("${US('1448375240586-882707db888b')}") center/cover`,
    thumb:      US('1448375240586-882707db888b', 400, 65),
    palette:    DARK('#4ade80','#86efac','rgba(74,222,128,0.25)'),
    type: 'preset', theme: 'dark', category: 'nature',
  },
  {
    id: 'dark-mountains', name: 'Dark Peaks',
    background: `url("${US('1464822759023-fed622ff2c3b')}") center/cover`,
    thumb:      US('1464822759023-fed622ff2c3b', 400, 65),
    palette:    DARK('#7c6eff','#a78bfa','rgba(124,110,255,0.28)'),
    type: 'preset', theme: 'dark', category: 'nature',
  },
  {
    id: 'night-city', name: 'Night City',
    background: `url("${US('1477959858617-67f85cf4f1df')}") center/cover`,
    thumb:      US('1477959858617-67f85cf4f1df', 400, 65),
    palette:    DARK('#f97316','#fb923c','rgba(249,115,22,0.28)'),
    type: 'preset', theme: 'dark', category: 'city',
  },
  {
    id: 'dark-ocean', name: 'Dark Ocean',
    background: `url("${US('1518020382113-a7e8fc38eac9')}") center/cover`,
    thumb:      US('1518020382113-a7e8fc38eac9', 400, 65),
    palette:    DARK('#38bdf8','#7dd3fc','rgba(56,189,248,0.28)'),
    type: 'preset', theme: 'dark', category: 'nature',
  },
  {
    id: 'aurora-lights', name: 'Aurora',
    background: `url("${US('1531366936337-7c912a4589a7')}") center/cover`,
    thumb:      US('1531366936337-7c912a4589a7', 400, 65),
    palette:    DARK('#34d399','#6ee7b7','rgba(52,211,153,0.28)'),
    type: 'preset', theme: 'dark', category: 'nature',
  },
  {
    id: 'dark-abstract', name: 'Dark Abstract',
    background: `url("${US('1526374965328-7f61d4dc18c5')}") center/cover`,
    thumb:      US('1526374965328-7f61d4dc18c5', 400, 65),
    palette:    DARK('#e879f9','#f0abfc','rgba(232,121,249,0.28)'),
    type: 'preset', theme: 'dark', category: 'abstract',
  },

  // ── Light ─────────────────────────────────────────────────────────────────

  {
    id: 'sunny-forest', name: 'Sunny Forest',
    background: `url("${US('1441974231531-c6227db76b6e')}") center/cover`,
    thumb:      US('1441974231531-c6227db76b6e', 400, 65),
    palette:    LIGHT('#166534','#15803d','rgba(22,101,52,0.25)'),
    type: 'preset', theme: 'light', category: 'nature',
  },
  {
    id: 'beach', name: 'Beach',
    background: `url("${US('1507525428034-b723cf961d3e')}") center/cover`,
    thumb:      US('1507525428034-b723cf961d3e', 400, 65),
    palette:    LIGHT('#0369a1','#0284c7','rgba(3,105,161,0.25)'),
    type: 'preset', theme: 'light', category: 'nature',
  },
  {
    id: 'mountain-day', name: 'Mountain Day',
    background: `url("${US('1506905925346-21bda4d32df4')}") center/cover`,
    thumb:      US('1506905925346-21bda4d32df4', 400, 65),
    palette:    LIGHT('#1d4ed8','#2563eb','rgba(29,78,216,0.25)'),
    type: 'preset', theme: 'light', category: 'nature',
  },
  {
    id: 'garden', name: 'Garden',
    background: `url("${US('1445462759119-dd59949e0fa0')}") center/cover`,
    thumb:      US('1445462759119-dd59949e0fa0', 400, 65),
    palette:    LIGHT('#9333ea','#a855f7','rgba(147,51,234,0.25)'),
    type: 'preset', theme: 'light', category: 'nature',
  },
  {
    id: 'sky-day', name: 'Blue Sky',
    background: `url("${US('1505118380757-91f5f5632de0')}") center/cover`,
    thumb:      US('1505118380757-91f5f5632de0', 400, 65),
    palette:    LIGHT('#0ea5e9','#38bdf8','rgba(14,165,233,0.25)'),
    type: 'preset', theme: 'light', category: 'nature',
  },
  {
    id: 'art-painting', name: 'Painting',
    background: `url("${US('1579783902614-a3fb3927b6a5')}") center/cover`,
    thumb:      US('1579783902614-a3fb3927b6a5', 400, 65),
    palette:    DARK('#fb923c','#fdba74','rgba(251,146,60,0.28)'),
    type: 'preset', theme: 'dark', category: 'art',
  },
  {
    id: 'light-abstract', name: 'Light Abstract',
    background: `url("${US('1558618666-fcd25c85cd64')}") center/cover`,
    thumb:      US('1558618666-fcd25c85cd64', 400, 65),
    palette:    LIGHT('#7c3aed','#8b5cf6','rgba(124,58,237,0.25)'),
    type: 'preset', theme: 'light', category: 'abstract',
  },

  // ── Gradient fallbacks (offline) ──────────────────────────────────────────

  {
    id: 'grad-midnight', name: 'Midnight',
    background: 'linear-gradient(135deg,#0f0c29 0%,#302b63 50%,#24243e 100%)',
    thumb:      '',
    palette:    DARK('#7c6eff','#a78bfa','rgba(124,110,255,0.28)'),
    type: 'preset', theme: 'dark', category: 'gradient',
  },
  {
    id: 'grad-galaxy', name: 'Galaxy Grad',
    background: 'linear-gradient(135deg,#030014 0%,#1e1b4b 45%,#2e1065 100%)',
    thumb:      '',
    palette:    DARK('#c084fc','#e879f9','rgba(192,132,252,0.25)'),
    type: 'preset', theme: 'dark', category: 'gradient',
  },
  {
    id: 'grad-sunset', name: 'Sunset',
    background: 'linear-gradient(135deg,#1a1a2e 0%,#6b1839 45%,#c84b31 100%)',
    thumb:      '',
    palette:    DARK('#f97316','#fb923c','rgba(249,115,22,0.28)'),
    type: 'preset', theme: 'dark', category: 'gradient',
  },
  {
    id: 'grad-ocean', name: 'Ocean',
    background: 'linear-gradient(135deg,#03071e 0%,#023e8a 50%,#0077b6 100%)',
    thumb:      '',
    palette:    DARK('#38bdf8','#7dd3fc','rgba(56,189,248,0.25)'),
    type: 'preset', theme: 'dark', category: 'gradient',
  },
]

// ─── Module ───────────────────────────────────────────────────────────────────
const KEY_WALLPAPER = 'scopiel_wallpaper'
const IDB_STORE     = 'wallpapers' as const

class WallpaperModule {
  private layerA!:  HTMLElement
  private layerB!:  HTMLElement
  private active:   'a' | 'b' = 'a'
  private current:  WallpaperEntry = PRESETS[0]

  init(): void {
    this.layerA = document.getElementById('wallpaper-a')!
    this.layerB = document.getElementById('wallpaper-b')!

    const saved = storageManager.get<{ id: string; type: string }>(KEY_WALLPAPER)

    if (saved?.type === 'custom') {
      this.loadCustomFromIDB()
    } else {
      const preset = saved ? (PRESETS.find(p => p.id === saved.id) ?? PRESETS[0]) : PRESETS[0]
      this.applyDirect(preset)
    }
  }

  getCurrent():  WallpaperEntry   { return this.current }
  getPresets():  WallpaperEntry[] { return PRESETS }

  async setPreset(preset: WallpaperEntry): Promise<void> {
    this.crossfade(preset)
    storageManager.set(KEY_WALLPAPER, { id: preset.id, type: 'preset' })
    this.emit(preset)
    logger.debug('Wallpaper', `Set preset: ${preset.id}`)
  }

  async setCustom(file: File): Promise<void> {
    const dataUrl = await this.readFile(file)
    const entry: WallpaperEntry = {
      id:         'custom',
      name:       'Custom',
      background: `url("${dataUrl}") center/cover no-repeat`,
      thumb:      dataUrl,
      palette:    { primary:'#7c6eff', secondary:'#a78bfa', glow:'rgba(124,110,255,0.25)', isDark:true },
      type:       'custom',
      theme:      'dark',
      category:   'gradient',
    }
    await storageManager.idbPut(IDB_STORE, { id: 'custom', dataUrl })
    this.crossfade(entry)
    storageManager.set(KEY_WALLPAPER, { id: 'custom', type: 'custom' })
    this.emit(entry)
  }

  // ─── Private ──────────────────────────────────────────────────────────────

  private applyDirect(entry: WallpaperEntry): void {
    this.current = entry
    const layer = this.active === 'a' ? this.layerA : this.layerB
    layer.style.background = entry.background
    layer.classList.add('wallpaper--active')
  }

  private crossfade(entry: WallpaperEntry): void {
    this.current = entry
    const incoming = this.active === 'a' ? this.layerB : this.layerA
    const outgoing  = this.active === 'a' ? this.layerA : this.layerB
    incoming.style.background = entry.background
    incoming.classList.add('wallpaper--active')
    outgoing.addEventListener('transitionend', () => outgoing.classList.remove('wallpaper--active'), { once: true })
    this.active = this.active === 'a' ? 'b' : 'a'
  }

  private emit(entry: WallpaperEntry): void {
    eventBus.emit('wallpaper:changed', { id: entry.id, url: entry.background })
  }

  private async loadCustomFromIDB(): Promise<void> {
    try {
      const stored = await storageManager.idbGet<{ id: string; dataUrl: string }>(IDB_STORE, 'custom')
      if (stored?.dataUrl) {
        const entry: WallpaperEntry = {
          id: 'custom', name: 'Custom',
          background: `url("${stored.dataUrl}") center/cover no-repeat`,
          thumb: stored.dataUrl,
          palette: { primary:'#7c6eff', secondary:'#a78bfa', glow:'rgba(124,110,255,0.25)', isDark:true },
          type: 'custom', theme: 'dark', category: 'gradient',
        }
        this.applyDirect(entry)
        return
      }
    } catch { /* fall through */ }
    this.applyDirect(PRESETS[0])
  }

  private readFile(file: File): Promise<string> {
    return new Promise((res, rej) => {
      const r = new FileReader()
      r.onload  = () => res(r.result as string)
      r.onerror = () => rej(r.error)
      r.readAsDataURL(file)
    })
  }
}

export const wallpaperModule = new WallpaperModule()
