import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import { eventBus } from '@/utils/EventBus'
import type { ColorPalette } from '@/types'

export interface WallpaperEntry {
  id:         string
  name:       string
  background: string      // CSS background value
  palette:    ColorPalette
  type:       'preset' | 'custom'
}

// ─── 8 curated gradient presets ──────────────────────────────────────────────
export const PRESETS: WallpaperEntry[] = [
  {
    id: 'midnight', name: 'Midnight',
    background: 'linear-gradient(135deg,#0f0c29 0%,#302b63 50%,#24243e 100%)',
    palette: { primary:'#7c6eff', secondary:'#a78bfa', glow:'rgba(124,110,255,0.28)', isDark:true },
    type: 'preset',
  },
  {
    id: 'aurora', name: 'Aurora',
    background: 'linear-gradient(135deg,#0d1b2a 0%,#0b3d2e 45%,#3b0764 100%)',
    palette: { primary:'#34d399', secondary:'#6ee7b7', glow:'rgba(52,211,153,0.25)', isDark:true },
    type: 'preset',
  },
  {
    id: 'sunset', name: 'Sunset',
    background: 'linear-gradient(135deg,#1a1a2e 0%,#6b1839 45%,#c84b31 100%)',
    palette: { primary:'#f97316', secondary:'#fb923c', glow:'rgba(249,115,22,0.28)', isDark:true },
    type: 'preset',
  },
  {
    id: 'ocean', name: 'Ocean Deep',
    background: 'linear-gradient(135deg,#03071e 0%,#023e8a 50%,#0077b6 100%)',
    palette: { primary:'#38bdf8', secondary:'#7dd3fc', glow:'rgba(56,189,248,0.25)', isDark:true },
    type: 'preset',
  },
  {
    id: 'forest', name: 'Forest',
    background: 'linear-gradient(135deg,#0a1628 0%,#1a3a2a 55%,#0d2818 100%)',
    palette: { primary:'#4ade80', secondary:'#86efac', glow:'rgba(74,222,128,0.22)', isDark:true },
    type: 'preset',
  },
  {
    id: 'ember', name: 'Ember',
    background: 'linear-gradient(135deg,#150a0a 0%,#7f1d1d 55%,#431407 100%)',
    palette: { primary:'#f87171', secondary:'#fca5a5', glow:'rgba(248,113,113,0.25)', isDark:true },
    type: 'preset',
  },
  {
    id: 'galaxy', name: 'Galaxy',
    background: 'linear-gradient(135deg,#030014 0%,#1e1b4b 45%,#2e1065 100%)',
    palette: { primary:'#c084fc', secondary:'#e879f9', glow:'rgba(192,132,252,0.25)', isDark:true },
    type: 'preset',
  },
  {
    id: 'minimal', name: 'Minimal Dark',
    background: 'linear-gradient(135deg,#0d0d0d 0%,#1a1a1a 100%)',
    palette: { primary:'#e2e8f0', secondary:'#f1f5f9', glow:'rgba(226,232,240,0.18)', isDark:true },
    type: 'preset',
  },
]

const KEY_WALLPAPER = 'scopiel_wallpaper'
const IDB_STORE     = 'wallpapers' as const

class WallpaperModule {
  private layerA!: HTMLElement
  private layerB!: HTMLElement
  private active: 'a' | 'b' = 'a'
  private current: WallpaperEntry = PRESETS[0]

  init(): void {
    this.layerA = document.getElementById('wallpaper-a')!
    this.layerB = document.getElementById('wallpaper-b')!

    const saved = storageManager.get<WallpaperEntry>(KEY_WALLPAPER)

    if (saved?.type === 'custom') {
      this.loadCustomFromIDB(saved)
    } else {
      const preset = saved ? (PRESETS.find(p => p.id === saved.id) ?? PRESETS[0]) : PRESETS[0]
      this.applyDirect(preset)
    }
  }

  getCurrent(): WallpaperEntry { return this.current }
  getPresets(): WallpaperEntry[] { return PRESETS }

  async setPreset(preset: WallpaperEntry): Promise<void> {
    this.crossfade(preset)
    storageManager.set(KEY_WALLPAPER, { id: preset.id, type: 'preset' })
    this.emit(preset)
  }

  async setCustom(file: File): Promise<void> {
    const dataUrl = await this.readFileAsDataUrl(file)
    const entry: WallpaperEntry = {
      id:         'custom',
      name:       'Custom',
      background: `url("${dataUrl}") center/cover no-repeat`,
      palette:    { primary:'#7c6eff', secondary:'#a78bfa', glow:'rgba(124,110,255,0.25)', isDark:true },
      type:       'custom',
    }
    await storageManager.idbPut(IDB_STORE, { id: 'custom', dataUrl })
    this.crossfade(entry)
    storageManager.set(KEY_WALLPAPER, { id: 'custom', type: 'custom' })
    this.emit(entry)
  }

  // ─── Private ───────────────────────────────────────────────────────────────

  private applyDirect(entry: WallpaperEntry): void {
    this.current = entry
    const layer = this.active === 'a' ? this.layerA : this.layerB
    layer.style.background = entry.background
    layer.classList.add('wallpaper--active')
  }

  private crossfade(entry: WallpaperEntry): void {
    this.current = entry
    const incoming = this.active === 'a' ? this.layerB : this.layerA
    const outgoing = this.active === 'a' ? this.layerA : this.layerB

    incoming.style.background = entry.background
    incoming.classList.add('wallpaper--active')

    outgoing.addEventListener('transitionend', () => {
      outgoing.classList.remove('wallpaper--active')
    }, { once: true })

    this.active = this.active === 'a' ? 'b' : 'a'
    logger.debug('Wallpaper', `Changed to: ${entry.id}`)
  }

  private emit(entry: WallpaperEntry): void {
    eventBus.emit('wallpaper:changed', { id: entry.id, url: entry.background })
  }

  private async loadCustomFromIDB(saved: WallpaperEntry): Promise<void> {
    try {
      const stored = await storageManager.idbGet<{ id: string; dataUrl: string }>(IDB_STORE, 'custom')
      if (stored?.dataUrl) {
        const entry: WallpaperEntry = {
          ...saved,
          background: `url("${stored.dataUrl}") center/cover no-repeat`,
        }
        this.applyDirect(entry)
        return
      }
    } catch { /* fall through */ }
    this.applyDirect(PRESETS[0])
  }

  private readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload  = () => resolve(reader.result as string)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
  }
}

export const wallpaperModule = new WallpaperModule()
