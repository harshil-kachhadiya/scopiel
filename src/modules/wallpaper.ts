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
  // Dark and light take turns, so the library and the wallpaper of the day stay mixed. Accents are taken from each picture.
  { id:'milky-arch', name:'Milky Arch', background:PW('1709804889528-66d4e8f269f4'), thumb:PT('1709804889528-66d4e8f269f4'), palette:DARK('#6797f4','#aac5f9','rgba(103,151,244,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'blue-ridges', name:'Blue Ridges', background:PW('1552152370-fb05b25ff17d'), thumb:PT('1552152370-fb05b25ff17d'), palette:LIGHT('#195bb3','#1859af','rgba(25,91,179,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'blue-orbit', name:'Blue Orbit', background:PW('1663970206579-c157cba7edda'), thumb:PT('1663970206579-c157cba7edda'), palette:DARK('#6775f4','#a0a9f8','rgba(103,117,244,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'lilac-shore', name:'Lilac Shore', background:PW('1495785870240-c8456d5aeda2'), thumb:PT('1495785870240-c8456d5aeda2'), palette:LIGHT('#913b84','#a74498','rgba(145,59,132,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'emerald-aurora', name:'Emerald Aurora', background:PW('1604608672516-f1b9b1d37076'), thumb:PT('1604608672516-f1b9b1d37076'), palette:DARK('#67f4dd','#a0f8ea','rgba(103,244,221,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'white-flow', name:'White Flow', background:PW('1619252584172-a83a949b6efd'), thumb:PT('1619252584172-a83a949b6efd'), palette:LIGHT('#476085','#526e98','rgba(71,96,133,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'city-afterglow', name:'City Afterglow', background:PW('1549212333-0729e8c9555c'), thumb:PT('1549212333-0729e8c9555c'), palette:DARK('#827ae1','#b1acec','rgba(130,122,225,0.28)'), type:'preset', theme:'dark', category:'city' },
  { id:'golden-cloud', name:'Golden Cloud', background:PW('1656410783743-d5d454efe4d7'), thumb:PT('1656410783743-d5d454efe4d7'), palette:LIGHT('#2e7e8a','#276d77','rgba(46,126,138,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'night-earth', name:'Night Earth', background:PW('1663427929868-3941f957bb36'), thumb:PT('1663427929868-3941f957bb36'), palette:DARK('#6791f4','#a0bbf8','rgba(103,145,244,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'blossom-branch', name:'Blossom Branch', background:PW('1489537235181-fc05daed5805'), thumb:PT('1489537235181-fc05daed5805'), palette:LIGHT('#337299','#3b84b0','rgba(51,114,153,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'neon-cloud', name:'Neon Cloud', background:PW('1578185926328-db56802411f1'), thumb:PT('1578185926328-db56802411f1'), palette:DARK('#67b9f4','#a0d4f8','rgba(103,185,244,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'fresh-snow', name:'Fresh Snow', background:PW('1585773622274-3be290c6f8f8'), thumb:PT('1585773622274-3be290c6f8f8'), palette:LIGHT('#2877a4','#216287','rgba(40,119,164,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'fuji-night', name:'Fuji Night', background:PW('1673794784636-2e69436d3eee'), thumb:PT('1673794784636-2e69436d3eee'), palette:DARK('#6b73f0','#a3a7f5','rgba(107,115,240,0.28)'), type:'preset', theme:'dark', category:'japan' },
  { id:'coral-sky', name:'Coral Sky', background:PW('1564115484-a4aaa88d5449'), thumb:PT('1564115484-a4aaa88d5449'), palette:LIGHT('#944338','#ab4d40','rgba(148,67,56,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'night-curve', name:'Night Curve', background:PW('1686425374911-e0d752e09806'), thumb:PT('1686425374911-e0d752e09806'), palette:DARK('#6967f4','#a2a0f8','rgba(105,103,244,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'pink-folds', name:'Pink Folds', background:PW('1637611331620-51149c7ceb94'), thumb:PT('1637611331620-51149c7ceb94'), palette:LIGHT('#883b91','#8f3e98','rgba(136,59,145,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'mirror-galaxy', name:'Mirror Galaxy', background:PW('1592636120953-3d2b28ebfd69'), thumb:PT('1592636120953-3d2b28ebfd69'), palette:DARK('#739fe8','#cadbf6','rgba(115,159,232,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'lake-dawn', name:'Lake Dawn', background:PW('1506899619909-7dae079ba311'), thumb:PT('1506899619909-7dae079ba311'), palette:LIGHT('#956137','#7b502d','rgba(149,97,55,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'ember-ridges', name:'Ember Ridges', background:PW('1672917585946-339e22ac54dc'), thumb:PT('1672917585946-339e22ac54dc'), palette:DARK('#e49e77','#eec2aa','rgba(228,158,119,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'emerald-sea', name:'Emerald Sea', background:PW('1505870000807-1481b8924f11'), thumb:PT('1505870000807-1481b8924f11'), palette:LIGHT('#0a8070','#0a8a78','rgba(10,128,112,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'rose-aurora', name:'Rose Aurora', background:PW('1589392997806-0066ab70c2d9'), thumb:PT('1589392997806-0066ab70c2d9'), palette:DARK('#67f4c5','#a0f8db','rgba(103,244,197,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'above-clouds', name:'Above the Clouds', background:PW('1624087180397-67cf99a7acba'), thumb:PT('1624087180397-67cf99a7acba'), palette:LIGHT('#3b5791','#4465a7','rgba(59,87,145,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'neon-ribbon', name:'Neon Ribbon', background:PW('1654198340681-a2e0fc449f1b'), thumb:PT('1654198340681-a2e0fc449f1b'), palette:DARK('#7370eb','#a8a5f3','rgba(115,112,235,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'pearl-silk', name:'Pearl Silk', background:PW('1634655377962-e6e7b446e7e9'), thumb:PT('1634655377962-e6e7b446e7e9'), palette:LIGHT('#3b5491','#4460a7','rgba(59,84,145,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'violet-summit', name:'Violet Summit', background:PW('1696832631681-b290850e5843'), thumb:PT('1696832631681-b290850e5843'), palette:DARK('#7e75e6','#dfdcf9','rgba(126,117,230,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'mint-blossom', name:'Mint Blossom', background:PW('1598063183638-4ffe7c5f0f8d'), thumb:PT('1598063183638-4ffe7c5f0f8d'), palette:LIGHT('#347e7f','#347e7f','rgba(52,126,127,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'last-light', name:'Last Light', background:PW('1580533930523-399bfb296433'), thumb:PT('1580533930523-399bfb296433'), palette:DARK('#67b4f4','#a0d0f8','rgba(103,180,244,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'quiet-valley', name:'Quiet Valley', background:PW('1508108712903-49b7ef9b1df8'), thumb:PT('1508108712903-49b7ef9b1df8'), palette:LIGHT('#3a7792','#346b84','rgba(58,119,146,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'fire-ridge', name:'Fire Ridge', background:PW('1546702954-b2bbe07fc187'), thumb:PT('1546702954-b2bbe07fc187'), palette:DARK('#69bff2','#a1d7f7','rgba(105,191,242,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'cloud-ocean', name:'Cloud Ocean', background:PW('1547737694-af7c0238463b'), thumb:PT('1547737694-af7c0238463b'), palette:LIGHT('#a34a29','#934325','rgba(163,74,41,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'violet-wave', name:'Violet Wave', background:PW('1637825891028-564f672aa42c'), thumb:PT('1637825891028-564f672aa42c'), palette:DARK('#8e67f4','#b8a0f8','rgba(142,103,244,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'lone-tree', name:'Lone Tree', background:PW('1612787733353-dd9ead94246d'), thumb:PT('1612787733353-dd9ead94246d'), palette:LIGHT('#476085','#526e98','rgba(71,96,133,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'star-ridge', name:'Star Ridge', background:PW('1508402476522-c77c2fa4479d'), thumb:PT('1508402476522-c77c2fa4479d'), palette:DARK('#738ae8','#a7b6f1','rgba(115,138,232,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'calm-surf', name:'Calm Surf', background:PW('1624301749445-0404d5f42cf4'), thumb:PT('1624301749445-0404d5f42cf4'), palette:LIGHT('#376595','#3f75ab','rgba(55,101,149,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'velvet-cloud', name:'Velvet Cloud', background:PW('1774413971070-a36398e10d5a'), thumb:PT('1774413971070-a36398e10d5a'), palette:DARK('#7181ea','#b4bcf4','rgba(113,129,234,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'pearl-sphere', name:'Pearl Sphere', background:PW('1618005198919-d3d4b5a92ead'), thumb:PT('1618005198919-d3d4b5a92ead'), palette:LIGHT('#365b96','#3a61a1','rgba(54,91,150,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'alpine-village', name:'Alpine Village', background:PW('1639980473038-82cf8e1ea142'), thumb:PT('1639980473038-82cf8e1ea142'), palette:DARK('#67b5f4','#a0d1f8','rgba(103,181,244,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'snow-drift', name:'Snow Drift', background:PW('1678924587605-95551474f015'), thumb:PT('1678924587605-95551474f015'), palette:LIGHT('#476085','#526e98','rgba(71,96,133,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'soft-prism', name:'Soft Prism', background:PW('1647346425804-34383b95644b'), thumb:PT('1647346425804-34383b95644b'), palette:DARK('#f26975','#f7a1a9','rgba(242,105,117,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'paper-hills', name:'Paper Hills', background:PW('1705097565168-fb30476501e5'), thumb:PT('1705097565168-fb30476501e5'), palette:LIGHT('#476085','#526e98','rgba(71,96,133,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'aurora-peak', name:'Lofoten Night', background:PW('1593378026483-2a1fd46a35bd'), thumb:PT('1593378026483-2a1fd46a35bd'), palette:DARK('#34d399','#6ee7b7','rgba(52,211,153,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'northern-lights', name:'Northern Lights', background:PW('1483347756197-71ef80e95f73'), thumb:PT('1483347756197-71ef80e95f73'), palette:DARK('#4ade80','#86efac','rgba(74,222,128,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'aurora-lake', name:'Aurora Lake', background:PW('1475518845976-0fd87b7e4e5d'), thumb:PT('1475518845976-0fd87b7e4e5d'), palette:DARK('#4ade80','#86efac','rgba(74,222,128,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'milky-ridge', name:'Milky Way Ridge', background:PW('1515705576963-95cad62945b6'), thumb:PT('1515705576963-95cad62945b6'), palette:DARK('#818cf8','#a5b4fc','rgba(129,140,248,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'pink-galaxy', name:'Pink Galaxy', background:PW('1519681393784-d120267933ba'), thumb:PT('1519681393784-d120267933ba'), palette:DARK('#f472b6','#f9a8d4','rgba(244,114,182,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'magenta-wave', name:'Magenta Wave', background:PW('1620641788421-7a1c342ea42e'), thumb:PT('1620641788421-7a1c342ea42e'), palette:DARK('#e879f9','#f0abfc','rgba(232,121,249,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'misty-pines', name:'Misty Pines', background:PW('1734822309193-18d7172ee4d5'), thumb:PT('1734822309193-18d7172ee4d5'), palette:DARK('#94a3b8','#cbd5e1','rgba(148,163,184,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'crescent-dusk', name:'Crescent Dusk', background:PW('1614989799749-6c1e704dca56'), thumb:PT('1614989799749-6c1e704dca56'), palette:DARK('#c4b5fd','#ddd6fe','rgba(196,181,253,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'neon-alley', name:'Neon Alley', background:PW('1601042879364-f3947d3f9c16'), thumb:PT('1601042879364-f3947d3f9c16'), palette:DARK('#22d3ee','#67e8f9','rgba(34,211,238,0.28)'), type:'preset', theme:'dark', category:'city' },
  { id:'cotton-sky', name:'Cotton Sky', background:PW('1779380033776-ca3c5e64c893'), thumb:PT('1779380033776-ca3c5e64c893'), palette:LIGHT('#db2777','#ec4899','rgba(219,39,119,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'cloud-nine', name:'Cloud Nine', background:PW('1763344321010-39eb004fb6b4'), thumb:PT('1763344321010-39eb004fb6b4'), palette:LIGHT('#0369a1','#0284c7','rgba(3,105,161,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'rose-horizon', name:'Rose Horizon', background:PW('1663247168780-3fafc8c10c64'), thumb:PT('1663247168780-3fafc8c10c64'), palette:LIGHT('#be185d','#db2777','rgba(190,24,93,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'soft-peach', name:'Soft Peach', background:PW('1635776062043-223faf322554'), thumb:PT('1635776062043-223faf322554'), palette:LIGHT('#c2410c','#ea580c','rgba(194,65,12,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'blush-wave', name:'Blush Wave', background:PW('1679193559674-860ef78899bc'), thumb:PT('1679193559674-860ef78899bc'), palette:LIGHT('#e11d48','#f43f5e','rgba(225,29,72,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'fuji-pagoda', name:'Fuji Pagoda', background:PW('1762018824220-d4a9ebda2b28'), thumb:PT('1762018824220-d4a9ebda2b28'), palette:LIGHT('#be185d','#db2777','rgba(190,24,93,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'fuji-blossom', name:'Fuji Blossom', background:PW('1783589497565-d77151b8a5a0'), thumb:PT('1783589497565-d77151b8a5a0'), palette:LIGHT('#0e7490','#0891b2','rgba(14,116,144,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'sakura-pink', name:'Sakura Pink', background:PW('1522383225653-ed111181a951'), thumb:PT('1522383225653-ed111181a951'), palette:LIGHT('#be185d','#db2777','rgba(190,24,93,0.22)'), type:'preset', theme:'light', category:'japan' },

  // ── Gradients (offline, always work) ──────────────────────────────────────
  { id:'grad-sunset',   name:'Sunset',   background:'linear-gradient(135deg,#1a1a2e 0%,#6b1839 45%,#c84b31 100%)', thumb:'', palette:DARK('#f97316','#fb923c','rgba(249,115,22,0.28)'),  type:'preset', theme:'dark', category:'gradient' },
  { id:'grad-ocean',    name:'Ocean',    background:'linear-gradient(135deg,#03071e 0%,#023e8a 50%,#0077b6 100%)', thumb:'', palette:DARK('#38bdf8','#7dd3fc','rgba(56,189,248,0.25)'),  type:'preset', theme:'dark', category:'gradient' },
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

/** Wallpapers that were taken out (in 1.77) and the one that comes closest, so nobody's page falls back to the default or flips between light and dark. */
const REPLACED: Record<string, string> = {
  'deep-blue': 'blue-orbit', 'violet-haze': 'violet-wave', 'tokyo-tower': 'city-afterglow', 'meguro-nights': 'neon-alley',
  'lavender-glow': 'lilac-shore', 'white-dunes': 'paper-hills', 'sakura-mirror': 'mint-blossom', 'torii-forest': 'fuji-night',
  'sakura-sky': 'blossom-branch', 'grad-midnight': 'aurora-mesh', 'grad-galaxy': 'grad-nebula', 'grad-ember': 'grad-sunset',
  'grad-aurora': 'grad-lagoon',
}
/** A built-in wallpaper by its id, also by the id of one that is gone. */
export const presetById = (id: string): WallpaperEntry | undefined => PRESETS.find(p => p.id === (REPLACED[id] ?? id))

let themeApplyHook: ((e: WallpaperEntry) => void) | null = null
export function onUserWallpaperRestored(fn: (e: WallpaperEntry) => void): void { themeApplyHook = fn }

/**
 * boot.js paints this before the app loads. Gradients are tiny, so they are stored as they are;
 * photos use a small blurred preview that wallpaperAdaptive saves once the image has been read.
 */
const KEY_BOOT_BG = 'scopiel_boot_bg'
const KEY_LQIP    = 'scopiel_lqip'
function rememberBoot(entry: WallpaperEntry): void {
  try {
    if (!entry.background.startsWith('url(')) { localStorage.setItem(KEY_BOOT_BG, entry.background); return }
    const map = JSON.parse(localStorage.getItem(KEY_LQIP) || '{}') as Record<string, string>
    const lqip = map[entry.id]
    if (lqip) localStorage.setItem(KEY_BOOT_BG, `url("${lqip}") center/cover no-repeat`)
    // no preview yet (first time this photo is shown): keep the previous one rather than a wrong image
  } catch { /* storage full or unavailable */ }
}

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
      const preset = (saved && presetById(saved.id)) ?? PRESETS[0]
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
    rememberBoot(entry)
    const layer  = this.active === 'a' ? this.layerA : this.layerB
    layer.style.background = entry.background
    layer.classList.add('wallpaper--active')
  }

  private fadeTimer: ReturnType<typeof setTimeout> | null = null
  private fadeToken = 0
  private chosen = false

  /**
   * Fade the new wallpaper in on top of the old one.
   * The image is preloaded first so the fade never starts on an empty layer, and the old
   * layer is retired on a timer (a `transitionend` listener never fires for it).
   */
  private crossfade(entry: WallpaperEntry): void {
    this.chosen = true
    this.current = entry
    rememberBoot(entry)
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
    if (this.chosen) return                       // another one was picked while this was being read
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
