import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import { eventBus } from '@/utils/EventBus'
import type { ColorPalette } from '@/types'

export type WallpaperTheme    = 'dark' | 'light'
export type WallpaperCategory = 'gradient' | 'nature' | 'space' | 'city' | 'abstract' | 'art'

export interface WallpaperEntry {
  id:         string
  name:       string
  background: string        // CSS value for the actual wallpaper layer
  thumb:      string        // thumbnail URL — empty string = use gradient
  palette:    ColorPalette
  type:       'preset' | 'custom'
  theme:      WallpaperTheme
  category:   WallpaperCategory
}

// ─── picsum.photos — free CDN, no auth, stable by ID ─────────────────────────
const P  = (id: number) => `https://picsum.photos/id/${id}/400/250`
const PW = (id: number) => `url("https://picsum.photos/id/${id}/1920/1080") center/cover no-repeat`

const DARK  = (p: string, s: string, g: string): ColorPalette => ({ primary:p, secondary:s, glow:g, isDark:true  })
const LIGHT = (p: string, s: string, g: string): ColorPalette => ({ primary:p, secondary:s, glow:g, isDark:false })

export const PRESETS: WallpaperEntry[] = [

  // ── Signature default (offline, instant) ──────────────────────────────────
  { id:'aurora-mesh', name:'Aurora Mesh', background:'radial-gradient(60% 55% at 15% 12%,rgba(124,110,255,0.55) 0%,transparent 70%),radial-gradient(55% 50% at 88% 18%,rgba(56,189,248,0.38) 0%,transparent 70%),radial-gradient(60% 60% at 75% 95%,rgba(232,121,249,0.36) 0%,transparent 70%),radial-gradient(50% 50% at 10% 90%,rgba(52,211,153,0.22) 0%,transparent 70%),linear-gradient(160deg,#0b0b1a 0%,#10102a 50%,#0a0a18 100%)', thumb:'', palette:DARK('#8b7dff','#b4a7ff','rgba(139,125,255,0.30)'), type:'preset', theme:'dark', category:'gradient' },

  // ── Dark presets ──────────────────────────────────────────────────────────
  { id:'dark-mountains', name:'Dark Peaks',    background:PW(1084), thumb:P(1084), palette:DARK('#7c6eff','#a78bfa','rgba(124,110,255,0.28)'), type:'preset', theme:'dark', category:'nature'   },
  { id:'night-forest',   name:'Night Forest',  background:PW(1018), thumb:P(1018), palette:DARK('#4ade80','#86efac','rgba(74,222,128,0.25)'),  type:'preset', theme:'dark', category:'nature'   },
  { id:'dark-ocean',     name:'Deep Ocean',    background:PW(1056), thumb:P(1056), palette:DARK('#38bdf8','#7dd3fc','rgba(56,189,248,0.28)'),  type:'preset', theme:'dark', category:'nature'   },
  { id:'pine-forest',    name:'Pine Forest',   background:PW(1003), thumb:P(1003), palette:DARK('#34d399','#6ee7b7','rgba(52,211,153,0.25)'),  type:'preset', theme:'dark', category:'nature'   },
  { id:'night-city',     name:'Night City',    background:PW(593),  thumb:P(593),  palette:DARK('#f97316','#fb923c','rgba(249,115,22,0.28)'),  type:'preset', theme:'dark', category:'city'     },
  { id:'dark-rocks',     name:'Rocky Shore',   background:PW(1036), thumb:P(1036), palette:DARK('#60a5fa','#93c5fd','rgba(96,165,250,0.28)'),  type:'preset', theme:'dark', category:'nature'   },
  { id:'space-abstract', name:'Dark Abstract', background:PW(1039), thumb:P(1039), palette:DARK('#e879f9','#f0abfc','rgba(232,121,249,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'dark-canyon',    name:'Canyon',        background:PW(1047), thumb:P(1047), palette:DARK('#fb923c','#fdba74','rgba(251,146,60,0.28)'),  type:'preset', theme:'dark', category:'nature'   },

  // ── Light presets ─────────────────────────────────────────────────────────
  { id:'sunny-forest',   name:'Sunny Forest',  background:PW(15),   thumb:P(15),   palette:LIGHT('#166534','#15803d','rgba(22,101,52,0.25)'),  type:'preset', theme:'light', category:'nature'   },
  { id:'beach',          name:'Beach',         background:PW(43),   thumb:P(43),   palette:LIGHT('#0369a1','#0284c7','rgba(3,105,161,0.25)'),  type:'preset', theme:'light', category:'nature'   },
  { id:'mountain-day',   name:'Mountain Day',  background:PW(1016), thumb:P(1016), palette:LIGHT('#1d4ed8','#2563eb','rgba(29,78,216,0.25)'), type:'preset', theme:'light', category:'nature'   },
  { id:'garden',         name:'Garden',        background:PW(82),   thumb:P(82),   palette:LIGHT('#9333ea','#a855f7','rgba(147,51,234,0.25)'), type:'preset', theme:'light', category:'nature'   },
  { id:'blue-sky',       name:'Blue Sky',      background:PW(119),  thumb:P(119),  palette:LIGHT('#0ea5e9','#38bdf8','rgba(14,165,233,0.25)'), type:'preset', theme:'light', category:'nature'   },
  { id:'light-abstract', name:'Light Abstract',background:PW(193),  thumb:P(193),  palette:LIGHT('#7c3aed','#8b5cf6','rgba(124,58,237,0.25)'), type:'preset', theme:'light', category:'abstract' },

  // ── Gradients (offline, always work) ──────────────────────────────────────
  { id:'grad-midnight', name:'Midnight', background:'linear-gradient(135deg,#0f0c29 0%,#302b63 50%,#24243e 100%)', thumb:'', palette:DARK('#7c6eff','#a78bfa','rgba(124,110,255,0.28)'), type:'preset', theme:'dark', category:'gradient' },
  { id:'grad-galaxy',   name:'Galaxy',   background:'linear-gradient(135deg,#030014 0%,#1e1b4b 45%,#2e1065 100%)', thumb:'', palette:DARK('#c084fc','#e879f9','rgba(192,132,252,0.25)'), type:'preset', theme:'dark', category:'gradient' },
  { id:'grad-sunset',   name:'Sunset',   background:'linear-gradient(135deg,#1a1a2e 0%,#6b1839 45%,#c84b31 100%)', thumb:'', palette:DARK('#f97316','#fb923c','rgba(249,115,22,0.28)'),  type:'preset', theme:'dark', category:'gradient' },
  { id:'grad-ocean',    name:'Ocean',    background:'linear-gradient(135deg,#03071e 0%,#023e8a 50%,#0077b6 100%)', thumb:'', palette:DARK('#38bdf8','#7dd3fc','rgba(56,189,248,0.25)'),  type:'preset', theme:'dark', category:'gradient' },
  { id:'grad-ember',    name:'Ember',    background:'linear-gradient(135deg,#150a0a 0%,#7f1d1d 55%,#431407 100%)', thumb:'', palette:DARK('#f87171','#fca5a5','rgba(248,113,113,0.25)'),  type:'preset', theme:'dark', category:'gradient' },
  { id:'grad-aurora',   name:'Aurora',   background:'linear-gradient(135deg,#0d1b2a 0%,#0b3d2e 45%,#3b0764 100%)', thumb:'', palette:DARK('#34d399','#6ee7b7','rgba(52,211,153,0.28)'),  type:'preset', theme:'dark', category:'gradient' },
  { id:'grad-nebula',   name:'Nebula',   background:'radial-gradient(60% 55% at 20% 20%,rgba(236,72,153,0.45) 0%,transparent 70%),radial-gradient(55% 55% at 85% 75%,rgba(99,102,241,0.50) 0%,transparent 70%),linear-gradient(160deg,#0a0614 0%,#1a0b2e 100%)', thumb:'', palette:DARK('#e879f9','#f0abfc','rgba(232,121,249,0.28)'), type:'preset', theme:'dark', category:'gradient' },
  { id:'grad-lagoon',   name:'Lagoon',   background:'radial-gradient(60% 55% at 80% 15%,rgba(45,212,191,0.40) 0%,transparent 70%),radial-gradient(60% 60% at 15% 85%,rgba(56,189,248,0.34) 0%,transparent 70%),linear-gradient(160deg,#04141c 0%,#06283a 100%)', thumb:'', palette:DARK('#2dd4bf','#5eead4','rgba(45,212,191,0.28)'), type:'preset', theme:'dark', category:'gradient' },
  { id:'grad-dusk',     name:'Dusk',     background:'radial-gradient(60% 55% at 15% 85%,rgba(251,146,60,0.40) 0%,transparent 70%),radial-gradient(60% 55% at 85% 15%,rgba(167,139,250,0.40) 0%,transparent 70%),linear-gradient(160deg,#120a1c 0%,#2a1233 100%)', thumb:'', palette:DARK('#fb923c','#fdba74','rgba(251,146,60,0.28)'), type:'preset', theme:'dark', category:'gradient' },
  { id:'grad-pearl',    name:'Pearl',    background:'radial-gradient(60% 55% at 15% 15%,rgba(167,139,250,0.35) 0%,transparent 70%),radial-gradient(60% 55% at 85% 85%,rgba(125,211,252,0.40) 0%,transparent 70%),linear-gradient(160deg,#f5f3ff 0%,#e0f2fe 100%)', thumb:'', palette:LIGHT('#6d28d9','#7c3aed','rgba(109,40,217,0.22)'), type:'preset', theme:'light', category:'gradient' },
  { id:'grad-peach',    name:'Peach',    background:'radial-gradient(60% 55% at 85% 15%,rgba(251,191,36,0.40) 0%,transparent 70%),radial-gradient(60% 55% at 15% 85%,rgba(244,114,182,0.35) 0%,transparent 70%),linear-gradient(160deg,#fff7ed 0%,#ffe4e6 100%)', thumb:'', palette:LIGHT('#c2410c','#ea580c','rgba(194,65,12,0.22)'), type:'preset', theme:'light', category:'gradient' },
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
    if (saved?.type === 'custom') this.loadCustomFromIDB()
    else {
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
    logger.debug('Wallpaper', `Set: ${preset.id}`)
  }

  async setCustom(file: File): Promise<void> {
    const dataUrl = await this.readFile(file)
    const entry: WallpaperEntry = {
      id: 'custom', name: 'Custom',
      background: `url("${dataUrl}") center/cover no-repeat`, thumb: dataUrl,
      palette: { primary:'#7c6eff', secondary:'#a78bfa', glow:'rgba(124,110,255,0.25)', isDark:true },
      type: 'custom', theme: 'dark', category: 'gradient',
    }
    await storageManager.idbPut(IDB_STORE, { id: 'custom', dataUrl })
    this.crossfade(entry)
    storageManager.set(KEY_WALLPAPER, { id: 'custom', type: 'custom' })
    this.emit(entry)
  }

  private applyDirect(entry: WallpaperEntry): void {
    this.current = entry
    const layer  = this.active === 'a' ? this.layerA : this.layerB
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
          background: `url("${stored.dataUrl}") center/cover no-repeat`, thumb: stored.dataUrl,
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
