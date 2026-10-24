import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import { eventBus } from '@/utils/EventBus'
import type { ColorPalette } from '@/types'
import { userWallpapers } from '@/modules/userWallpapers'

export type WallpaperTheme    = 'dark' | 'light'
export type WallpaperCategory = 'gradient' | 'nature' | 'space' | 'city' | 'abstract' | 'art' | 'sky' | 'japan' | 'anime' | 'samurai' | 'cars' | 'ethereal'

export interface WallpaperEntry {
  id:         string
  name:       string
  background: string        // CSS value for the actual wallpaper layer
  thumb:      string        // thumbnail URL — empty string = use gradient
  palette:    ColorPalette
  type:       'preset' | 'custom'
  theme:      WallpaperTheme
  category:   WallpaperCategory
  /** Attribution required by the image's licence (shown in the preview). */
  credit?:    { text: string; url: string }
}

// ─── Unsplash CDN — free licence, hotlinking is allowed ──────────────────────
const UNSPLASH = (id: string, q: string) => `https://images.unsplash.com/photo-${id}?${q}&auto=format&fit=crop&crop=entropy`
const PT = (id: string) => UNSPLASH(id, 'w=420&h=270&q=70')
const PW = (id: string) => `url("${UNSPLASH(id, 'w=2560&h=1440&q=80')}") center/cover no-repeat`

const DARK  = (p: string, s: string, g: string): ColorPalette => ({ primary:p, secondary:s, glow:g, isDark:true  })
const LIGHT = (p: string, s: string, g: string): ColorPalette => ({ primary:p, secondary:s, glow:g, isDark:false })

export const PRESETS: WallpaperEntry[] = [

  // ── Signature default (offline, instant) ──────────────────────────────────
  { id:'aurora-mesh', name:'Aurora Mesh', background:'radial-gradient(60% 55% at 15% 12%,rgba(124,110,255,0.55) 0%,transparent 70%),radial-gradient(55% 50% at 88% 18%,rgba(56,189,248,0.38) 0%,transparent 70%),radial-gradient(60% 60% at 75% 95%,rgba(232,121,249,0.36) 0%,transparent 70%),radial-gradient(50% 50% at 10% 90%,rgba(52,211,153,0.22) 0%,transparent 70%),linear-gradient(160deg,#0b0b1a 0%,#10102a 50%,#0a0a18 100%)', thumb:'', palette:DARK('#8b7dff','#b4a7ff','rgba(139,125,255,0.30)'), type:'preset', theme:'dark', category:'gradient' },

  // ── Curated photo wallpapers (Unsplash, free licence; no animals, no people) ──────────
  { id:'aurora-peak', name:'Lofoten Night', background:PW('1593378026483-2a1fd46a35bd'), thumb:PT('1593378026483-2a1fd46a35bd'), palette:DARK('#34d399','#6ee7b7','rgba(52,211,153,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'northern-lights', name:'Northern Lights', background:PW('1483347756197-71ef80e95f73'), thumb:PT('1483347756197-71ef80e95f73'), palette:DARK('#4ade80','#86efac','rgba(74,222,128,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'aurora-lake', name:'Aurora Lake', background:PW('1475518845976-0fd87b7e4e5d'), thumb:PT('1475518845976-0fd87b7e4e5d'), palette:DARK('#4ade80','#86efac','rgba(74,222,128,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'milky-ridge', name:'Milky Way Ridge', background:PW('1515705576963-95cad62945b6'), thumb:PT('1515705576963-95cad62945b6'), palette:DARK('#818cf8','#a5b4fc','rgba(129,140,248,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'pink-galaxy', name:'Pink Galaxy', background:PW('1519681393784-d120267933ba'), thumb:PT('1519681393784-d120267933ba'), palette:DARK('#f472b6','#f9a8d4','rgba(244,114,182,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'magenta-wave', name:'Magenta Wave', background:PW('1620641788421-7a1c342ea42e'), thumb:PT('1620641788421-7a1c342ea42e'), palette:DARK('#e879f9','#f0abfc','rgba(232,121,249,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'deep-blue', name:'Deep Blue', background:PW('1579548122080-c35fd6820ecb'), thumb:PT('1579548122080-c35fd6820ecb'), palette:DARK('#38bdf8','#7dd3fc','rgba(56,189,248,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'violet-haze', name:'Violet Haze', background:PW('1614852206732-6728910dc175'), thumb:PT('1614852206732-6728910dc175'), palette:DARK('#a78bfa','#c4b5fd','rgba(167,139,250,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'misty-pines', name:'Misty Pines', background:PW('1734822309193-18d7172ee4d5'), thumb:PT('1734822309193-18d7172ee4d5'), palette:DARK('#94a3b8','#cbd5e1','rgba(148,163,184,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'crescent-dusk', name:'Crescent Dusk', background:PW('1614989799749-6c1e704dca56'), thumb:PT('1614989799749-6c1e704dca56'), palette:DARK('#c4b5fd','#ddd6fe','rgba(196,181,253,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'neon-alley', name:'Neon Alley', background:PW('1601042879364-f3947d3f9c16'), thumb:PT('1601042879364-f3947d3f9c16'), palette:DARK('#22d3ee','#67e8f9','rgba(34,211,238,0.28)'), type:'preset', theme:'dark', category:'city' },
  { id:'tokyo-tower', name:'Tokyo Night', background:PW('1618397806621-290788301ced'), thumb:PT('1618397806621-290788301ced'), palette:DARK('#2dd4bf','#5eead4','rgba(45,212,191,0.28)'), type:'preset', theme:'dark', category:'city' },
  { id:'meguro-nights', name:'Meguro Nights', background:PW('1524413840807-0c3cb6fa808d'), thumb:PT('1524413840807-0c3cb6fa808d'), palette:DARK('#f472b6','#f9a8d4','rgba(244,114,182,0.28)'), type:'preset', theme:'dark', category:'japan' },
  { id:'cotton-sky', name:'Cotton Sky', background:PW('1779380033776-ca3c5e64c893'), thumb:PT('1779380033776-ca3c5e64c893'), palette:LIGHT('#db2777','#ec4899','rgba(219,39,119,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'cloud-nine', name:'Cloud Nine', background:PW('1763344321010-39eb004fb6b4'), thumb:PT('1763344321010-39eb004fb6b4'), palette:LIGHT('#0369a1','#0284c7','rgba(3,105,161,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'rose-horizon', name:'Rose Horizon', background:PW('1663247168780-3fafc8c10c64'), thumb:PT('1663247168780-3fafc8c10c64'), palette:LIGHT('#be185d','#db2777','rgba(190,24,93,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'soft-peach', name:'Soft Peach', background:PW('1635776062043-223faf322554'), thumb:PT('1635776062043-223faf322554'), palette:LIGHT('#c2410c','#ea580c','rgba(194,65,12,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'lavender-glow', name:'Lavender Glow', background:PW('1658998765622-962cb51e7888'), thumb:PT('1658998765622-962cb51e7888'), palette:LIGHT('#6d28d9','#7c3aed','rgba(109,40,217,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'blush-wave', name:'Blush Wave', background:PW('1679193559674-860ef78899bc'), thumb:PT('1679193559674-860ef78899bc'), palette:LIGHT('#e11d48','#f43f5e','rgba(225,29,72,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'white-dunes', name:'White Dunes', background:PW('1619409437363-1b1d6e539836'), thumb:PT('1619409437363-1b1d6e539836'), palette:LIGHT('#b45309','#d97706','rgba(180,83,9,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'fuji-pagoda', name:'Fuji Pagoda', background:PW('1762018824220-d4a9ebda2b28'), thumb:PT('1762018824220-d4a9ebda2b28'), palette:LIGHT('#be185d','#db2777','rgba(190,24,93,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'fuji-blossom', name:'Fuji Blossom', background:PW('1783589497565-d77151b8a5a0'), thumb:PT('1783589497565-d77151b8a5a0'), palette:LIGHT('#0e7490','#0891b2','rgba(14,116,144,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'sakura-mirror', name:'Sakura Mirror', background:PW('1493589976221-c2357c31ad77'), thumb:PT('1493589976221-c2357c31ad77'), palette:LIGHT('#be185d','#db2777','rgba(190,24,93,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'torii-forest', name:'Torii Forest', background:PW('1775990631080-15d639e18ce7'), thumb:PT('1775990631080-15d639e18ce7'), palette:LIGHT('#c2410c','#ea580c','rgba(194,65,12,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'sakura-pink', name:'Sakura Pink', background:PW('1522383225653-ed111181a951'), thumb:PT('1522383225653-ed111181a951'), palette:LIGHT('#be185d','#db2777','rgba(190,24,93,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'sakura-sky', name:'Sakura Sky', background:PW('1516205651411-aef33a44f7c2'), thumb:PT('1516205651411-aef33a44f7c2'), palette:LIGHT('#0e7490','#0891b2','rgba(14,116,144,0.22)'), type:'preset', theme:'light', category:'japan' },

  // ── Original dark aura characters (generic archetypes, created for SCOPIEL) ──────────
  { id:'aura-crimson', name:'Crimson Moon Duelist', background:`url("/wallpapers/aura-crimson-moon.svg") center/cover no-repeat`, thumb:'/wallpapers/aura-crimson-moon.svg', palette:DARK('#ff2d55','#ff8a9b','rgba(255,45,85,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'aura-violet', name:'Violet Storm Blade', background:`url("/wallpapers/aura-violet-storm.svg") center/cover no-repeat`, thumb:'/wallpapers/aura-violet-storm.svg', palette:DARK('#a855f7','#d8b4fe','rgba(168,85,247,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'aura-ice', name:'Ice Blade', background:`url("/wallpapers/aura-ice-blade.svg") center/cover no-repeat`, thumb:'/wallpapers/aura-ice-blade.svg', palette:DARK('#38bdf8','#bae6fd','rgba(56,189,248,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'aura-ninja', name:'Shadow Ninja', background:`url("/wallpapers/aura-shadow-ninja.svg") center/cover no-repeat`, thumb:'/wallpapers/aura-shadow-ninja.svg', palette:DARK('#e879f9','#f5d0fe','rgba(232,121,249,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'aura-captain', name:'Sea Captain', background:`url("/wallpapers/aura-sea-captain.svg") center/cover no-repeat`, thumb:'/wallpapers/aura-sea-captain.svg', palette:DARK('#fbbf24','#fde68a','rgba(251,191,36,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'aura-scout', name:'Wall Scout', background:`url("/wallpapers/aura-wall-scout.svg") center/cover no-repeat`, thumb:'/wallpapers/aura-wall-scout.svg', palette:DARK('#34d399','#a7f3d0','rgba(52,211,153,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'aura-witch', name:'Cheeky Witch', background:`url("/wallpapers/aura-cheeky-witch.svg") center/cover no-repeat`, thumb:'/wallpapers/aura-cheeky-witch.svg', palette:DARK('#f472b6','#67e8f9','rgba(244,114,182,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'aura-trickster', name:'Night Trickster', background:`url("/wallpapers/aura-night-trickster.svg") center/cover no-repeat`, thumb:'/wallpapers/aura-night-trickster.svg', palette:DARK('#fb7185','#fde68a','rgba(251,113,133,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'aura-rain', name:'Rain Duelist', background:`url("/wallpapers/aura-rain-duelist.svg") center/cover no-repeat`, thumb:'/wallpapers/aura-rain-duelist.svg', palette:DARK('#93c5fd','#e0f2fe','rgba(147,197,253,0.28)'), type:'preset', theme:'dark', category:'anime' },

  // ── Original anime-style watercolour portraits (Unsplash licence) ─────────────────
  { id:'anime-watercolor-1', name:'Watercolour Muse', background:PW('1644417089758-54153e3a7a6b'), thumb:PT('1644417089758-54153e3a7a6b'), palette:LIGHT('#a21caf','#c026d3','rgba(162,28,175,0.22)'), type:'preset', theme:'light', category:'anime' },
  { id:'anime-watercolor-2', name:'Emerald Eyes', background:PW('1644417089793-f2145c957736'), thumb:PT('1644417089793-f2145c957736'), palette:LIGHT('#b45309','#d97706','rgba(180,83,9,0.22)'), type:'preset', theme:'light', category:'anime' },

  // ── Licensed illustration (Wikimedia Commons) ──────────────────────────────────────
  { id:'anime-sakura-girl', name:'Sakura Breeze', background:`url("https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/Anime_Girl.png/1920px-Anime_Girl.png") center/cover no-repeat`, thumb:'https://upload.wikimedia.org/wikipedia/commons/thumb/0/08/Anime_Girl.png/500px-Anime_Girl.png', palette:LIGHT('#be185d','#db2777','rgba(190,24,93,0.22)'), type:'preset', theme:'light', category:'anime', credit:{ text:'“Anime Girl” by Niabot, CC BY 3.0', url:'https://commons.wikimedia.org/wiki/File:Anime_Girl.png' } },

  // ── Original anime-style scenes (created for SCOPIEL — no third-party artwork) ──────
  { id:'anime-twilight', name:'Twilight Rooftops', background:`url("/wallpapers/anime-twilight-rooftops.svg") center/cover no-repeat`, thumb:'/wallpapers/anime-twilight-rooftops.svg', palette:DARK('#f472b6','#f9a8d4','rgba(244,114,182,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'anime-torii', name:'Moonlit Torii', background:`url("/wallpapers/anime-moonlit-torii.svg") center/cover no-repeat`, thumb:'/wallpapers/anime-moonlit-torii.svg', palette:DARK('#93c5fd','#bfdbfe','rgba(147,197,253,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'anime-sakura-night', name:'Sakura Night', background:`url("/wallpapers/anime-sakura-night.svg") center/cover no-repeat`, thumb:'/wallpapers/anime-sakura-night.svg', palette:DARK('#f9a8d4','#fbcfe8','rgba(249,168,212,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'anime-neon', name:'Neon Skyline', background:`url("/wallpapers/anime-neon-skyline.svg") center/cover no-repeat`, thumb:'/wallpapers/anime-neon-skyline.svg', palette:DARK('#e879f9','#f0abfc','rgba(232,121,249,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'anime-rail', name:'Starlit Rail', background:`url("/wallpapers/anime-starlit-rail.svg") center/cover no-repeat`, thumb:'/wallpapers/anime-starlit-rail.svg', palette:DARK('#818cf8','#a5b4fc','rgba(129,140,248,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'anime-lanterns', name:'Lantern Festival', background:`url("/wallpapers/anime-lantern-festival.svg") center/cover no-repeat`, thumb:'/wallpapers/anime-lantern-festival.svg', palette:DARK('#fb923c','#fdba74','rgba(251,146,60,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'anime-summer', name:'Summer Clouds', background:`url("/wallpapers/anime-summer-clouds.svg") center/cover no-repeat`, thumb:'/wallpapers/anime-summer-clouds.svg', palette:LIGHT('#0369a1','#0284c7','rgba(3,105,161,0.22)'), type:'preset', theme:'light', category:'anime' },
  { id:'anime-dawn', name:'Blossom Dawn', background:`url("/wallpapers/anime-blossom-dawn.svg") center/cover no-repeat`, thumb:'/wallpapers/anime-blossom-dawn.svg', palette:LIGHT('#be185d','#db2777','rgba(190,24,93,0.22)'), type:'preset', theme:'light', category:'anime' },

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
  { id:'grad-cloud',  name:'Cloud',       background:'radial-gradient(60% 55% at 20% 15%,rgba(147,197,253,0.55) 0%,transparent 70%),radial-gradient(55% 50% at 85% 85%,rgba(199,210,254,0.60) 0%,transparent 70%),linear-gradient(160deg,#f8fafc 0%,#e0f2fe 100%)', thumb:'', palette:LIGHT('#1d4ed8','#2563eb','rgba(29,78,216,0.22)'), type:'preset', theme:'light', category:'gradient' },
  { id:'grad-rose',   name:'Rose Quartz', background:'radial-gradient(60% 55% at 80% 20%,rgba(251,207,232,0.75) 0%,transparent 70%),radial-gradient(60% 55% at 15% 85%,rgba(253,186,116,0.35) 0%,transparent 70%),linear-gradient(160deg,#fff1f2 0%,#fce7f3 100%)', thumb:'', palette:LIGHT('#be185d','#db2777','rgba(190,24,93,0.22)'), type:'preset', theme:'light', category:'gradient' },
  { id:'grad-mint',   name:'Mint',        background:'radial-gradient(60% 55% at 15% 20%,rgba(167,243,208,0.65) 0%,transparent 70%),radial-gradient(55% 50% at 85% 80%,rgba(153,246,228,0.45) 0%,transparent 70%),linear-gradient(160deg,#f0fdf4 0%,#ecfeff 100%)', thumb:'', palette:LIGHT('#047857','#059669','rgba(4,120,87,0.22)'), type:'preset', theme:'light', category:'gradient' },
  { id:'grad-sunlit', name:'Sunlit',      background:'radial-gradient(60% 55% at 85% 15%,rgba(253,224,71,0.50) 0%,transparent 70%),radial-gradient(60% 55% at 15% 85%,rgba(251,146,60,0.30) 0%,transparent 70%),linear-gradient(160deg,#fffbeb 0%,#fff7ed 100%)', thumb:'', palette:LIGHT('#b45309','#d97706','rgba(180,83,9,0.22)'), type:'preset', theme:'light', category:'gradient' },
]

let themeApplyHook: ((e: WallpaperEntry) => void) | null = null
export function onUserWallpaperRestored(fn: (e: WallpaperEntry) => void): void { themeApplyHook = fn }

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
    if (saved?.type === 'custom') this.loadUserFromIDB(saved.id)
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

  private fadeTimer: ReturnType<typeof setTimeout> | null = null
  private fadeToken = 0

  /**
   * Fade the new wallpaper in on top of the old one.
   * The image is preloaded first so the fade never starts on an empty layer, and the old
   * layer is retired on a timer (a `transitionend` listener never fires for it).
   */
  private crossfade(entry: WallpaperEntry): void {
    this.current = entry
    const my  = ++this.fadeToken
    const url = entry.background.match(/url\("(.+?)"\)/)?.[1]

    const run = () => {
      if (my !== this.fadeToken) return                      // a newer choice superseded this one
      if (this.fadeTimer) clearTimeout(this.fadeTimer)
      const incoming = this.active === 'a' ? this.layerB : this.layerA
      const outgoing = this.active === 'a' ? this.layerA : this.layerB
      incoming.style.background = entry.background
      incoming.style.zIndex = '2'
      outgoing.style.zIndex = '1'
      incoming.classList.add('wallpaper--active')
      this.active = this.active === 'a' ? 'b' : 'a'
      this.fadeTimer = setTimeout(() => outgoing.classList.remove('wallpaper--active'), 950)
    }

    if (url && !url.startsWith('data:')) {
      const img = new Image()
      img.onload = run
      img.onerror = run
      img.src = url
    } else {
      run()
    }
  }

  private emit(entry: WallpaperEntry): void {
    eventBus.emit('wallpaper:changed', { id: entry.id, url: entry.background })
  }

  /** Apply any entry (used for the user's own uploads) and remember it. */
  applyEntry(entry: WallpaperEntry): void {
    this.crossfade(entry)
    storageManager.set(KEY_WALLPAPER, { id: entry.id, type: entry.type })
    this.emit(entry)
  }

  private async loadUserFromIDB(id: string): Promise<void> {
    const entry = await userWallpapers.get(id)
    if (entry) { this.applyDirect(entry); themeApplyHook?.(entry); return }
    this.applyDirect(PRESETS[0])
  }

  /** The user's uploaded image, if one is stored on this device. */
  async getCustom(): Promise<WallpaperEntry | null> {
    try {
      const stored = await storageManager.idbGet<{ id: string; dataUrl: string }>(IDB_STORE, 'custom')
      if (!stored?.dataUrl) return null
      return {
        id: 'custom', name: 'My upload',
        background: `url("${stored.dataUrl}") center/cover no-repeat`, thumb: stored.dataUrl,
        palette: { primary:'#7c6eff', secondary:'#a78bfa', glow:'rgba(124,110,255,0.25)', isDark:true },
        type: 'custom', theme: 'dark', category: 'gradient',
      }
    } catch { return null }
  }

  /** Re-apply the stored upload (after the user switched to another wallpaper). */
  async useCustom(): Promise<WallpaperEntry | null> {
    const entry = await this.getCustom()
    if (!entry) return null
    this.crossfade(entry)
    storageManager.set(KEY_WALLPAPER, { id: 'custom', type: 'custom' })
    this.emit(entry)
    return entry
  }

  /** Remove the stored upload; falls back to the default wallpaper if it was active. */
  async removeCustom(): Promise<void> {
    try { await storageManager.idbDelete(IDB_STORE, 'custom') } catch { /* nothing stored */ }
    if (this.current.id === 'custom') await this.setPreset(PRESETS[0])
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
