import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import { eventBus } from '@/utils/EventBus'
import type { ColorPalette } from '@/types'
import { userWallpapers } from '@/modules/userWallpapers'
import { liveWallpaper, tidyLiveVideos } from '@/modules/liveWallpaper'
import { toastManager } from '@/utils/ToastManager'

export type WallpaperTheme    = 'dark' | 'light'
export type WallpaperCategory = 'nature' | 'space' | 'city' | 'abstract' | 'art' | 'sky' | 'japan' | 'anime' | 'samurai' | 'cars' | 'ethereal'

export interface WallpaperEntry {
  id:         string
  name:       string
  background: string        // CSS value for the actual wallpaper layer
  thumb:      string        // thumbnail URL
  palette:    ColorPalette
  type:       'preset' | 'custom'
  theme:      WallpaperTheme
  category:   WallpaperCategory
  /** Attribution required by the image's licence (shown in the preview). */
  credit?:    { text: string; url: string }
  /** File name of the looping video that plays on top of the still picture (see liveWallpaper.ts). */
  live?:      string
}

// ─── Unsplash CDN — free licence, hotlinking is allowed ──────────────────────
// `tune` is optional: `rect=x,y,w,h` picks the part of the picture that keeps the subject clear of the clock (in pixels of
// the original), `exp=-5` makes a night picture a little darker so the date stays easy to read.
const UNSPLASH = (id: string, size: string, tune = '') =>
  `https://images.unsplash.com/${id.startsWith('vector-') ? id : `photo-${id}`}?${size}&auto=format&fit=crop${tune.includes('rect=') ? '' : '&crop=entropy'}${tune && `&${tune}`}`
const PT = (id: string, tune?: string) => UNSPLASH(id, 'w=420&h=270&q=70', tune)
const PW = (id: string, tune?: string) => `url("${UNSPLASH(id, 'w=2560&h=1440&q=80', tune)}") center/cover no-repeat`

const LIVE_STILL = (name: string) => `url("/live/${name}.jpg") center/cover no-repeat`

const DARK  = (p: string, s: string, g: string): ColorPalette => ({ primary:p, secondary:s, glow:g, isDark:true  })
const LIGHT = (p: string, s: string, g: string): ColorPalette => ({ primary:p, secondary:s, glow:g, isDark:false })

export const PRESETS: WallpaperEntry[] = [
  // ── Curated photo wallpapers (Unsplash, free licence; no animals, no people) ──────────
  // The first one is the default for new users. Dark and light take turns, so the library and the wallpaper of the day stay mixed. Accents are taken from each picture.
  { id:'planet-rise', name:'Planet Rise', background:PW('1656077217715-bdaeb06bd01f'), thumb:PT('1656077217715-bdaeb06bd01f'), palette:DARK('#5e95f3','#97bbf7','rgba(94,149,243,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'summer-beach', name:'Summer Beach', background:PW('vector-1783110078078-0c33d1d9864e'), thumb:PT('vector-1783110078078-0c33d1d9864e'), palette:LIGHT('#216d8c','#247699','rgba(33,109,140,0.22)'), type:'preset', theme:'light', category:'anime' },
  { id:'venice-night', name:'Venice Night', background:PW('1595000253638-f68d67028864','exp=-7'), thumb:PT('1595000253638-f68d67028864','exp=-7'), palette:DARK('#5eb1f3','#97ccf7','rgba(94,177,243,0.28)'), type:'preset', theme:'dark', category:'city' },
  { id:'fuji-sakura', name:'Fuji in Bloom', background:PW('1490806843957-31f4c9a91c65'), thumb:PT('1490806843957-31f4c9a91c65'), palette:LIGHT('#256c9d','#2874a9','rgba(37,108,157,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'moonlit-clouds', name:'Moonlit Clouds', background:PW('1548032567-7754bcfdea7f'), thumb:PT('1548032567-7754bcfdea7f'), palette:DARK('#7195f4','#aabff9','rgba(113,149,244,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'coral-moon', name:'Coral Moon', background:PW('1627719736178-dfadf8f370d9','rect=0,571,5366,3019'), thumb:PT('1627719736178-dfadf8f370d9','rect=0,571,5366,3019'), palette:LIGHT('#ba3a2c','#c63e2f','rgba(186,58,44,0.22)'), type:'preset', theme:'light', category:'ethereal' },
  { id:'torii-sunset', name:'Torii Sunset', background:PW('1795926130138-9394d7a16cb3','rect=1651,0,6440,3622&exp=-5'), thumb:PT('1795926130138-9394d7a16cb3','rect=1651,0,6440,3622&exp=-5'), palette:DARK('#f3955e','#f7bb97','rgba(243,149,94,0.28)'), type:'preset', theme:'dark', category:'japan' },
  { id:'manhattan-dawn', name:'Manhattan Dawn', background:PW('1546447208-9d7b923c0204'), thumb:PT('1546447208-9d7b923c0204'), palette:LIGHT('#2d50be','#2f55ca','rgba(45,80,190,0.22)'), type:'preset', theme:'light', category:'city' },
  { id:'crescent-glow', name:'Crescent Glow', background:PW('1666373108681-b4964c59bf9b'), thumb:PT('1666373108681-b4964c59bf9b'), palette:DARK('#b581e4','#d3b3ef','rgba(181,129,228,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'snow-sunrise', name:'Snow Sunrise', background:PW('vector-1786285898558-09adcfd32059'), thumb:PT('vector-1786285898558-09adcfd32059'), palette:LIGHT('#2c65ba','#2f6cc6','rgba(44,101,186,0.22)'), type:'preset', theme:'light', category:'anime' },
  { id:'blue-orbit', name:'Blue Orbit', background:PW('1663970206579-c157cba7edda'), thumb:PT('1663970206579-c157cba7edda'), palette:DARK('#6775f4','#a0a9f8','rgba(103,117,244,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'blue-ridges', name:'Blue Ridges', background:PW('1552152370-fb05b25ff17d'), thumb:PT('1552152370-fb05b25ff17d'), palette:LIGHT('#195bb3','#1859af','rgba(25,91,179,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'star-voyage', name:'Star Voyage', background:PW('1534447677768-be436bb09401','rect=1200,597,4800,2700'), thumb:PT('1534447677768-be436bb09401','rect=1200,597,4800,2700'), palette:DARK('#5e98f3','#97bcf7','rgba(94,152,243,0.28)'), type:'preset', theme:'dark', category:'ethereal' },
  { id:'golden-gate', name:'Golden Gate', background:PW('1490598000245-075175152d25','rect=0,1564,4064,2286'), thumb:PT('1490598000245-075175152d25','rect=0,1564,4064,2286'), palette:LIGHT('#2a6f74','#2e7a7f','rgba(42,111,116,0.22)'), type:'preset', theme:'light', category:'city' },
  { id:'milky-arch', name:'Milky Arch', background:PW('1709804889528-66d4e8f269f4'), thumb:PT('1709804889528-66d4e8f269f4'), palette:DARK('#6797f4','#aac5f9','rgba(103,151,244,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'desert-sun', name:'Desert Sun', background:PW('1763173998548-eada87ada4e6'), thumb:PT('1763173998548-eada87ada4e6'), palette:LIGHT('#a54b27','#b2512a','rgba(165,75,39,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'volcano-night', name:'Volcano Night', background:PW('1783843921279-f97505511c0c'), thumb:PT('1783843921279-f97505511c0c'), palette:DARK('#5e99f3','#97bdf7','rgba(94,153,243,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'pearl-silk', name:'Pearl Silk', background:PW('1634655377962-e6e7b446e7e9'), thumb:PT('1634655377962-e6e7b446e7e9'), palette:LIGHT('#3b5491','#4460a7','rgba(59,84,145,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'nebula-ink', name:'Nebula Ink', background:PW('1607499699372-7bb722dff7e2'), thumb:PT('1607499699372-7bb722dff7e2'), palette:DARK('#5e95f3','#97bbf7','rgba(94,149,243,0.28)'), type:'preset', theme:'dark', category:'art' },
  { id:'canvas-clouds', name:'Canvas Clouds', background:PW('1744571180310-a41e49d1269e','rect=204,0,2986,1680'), thumb:PT('1744571180310-a41e49d1269e','rect=204,0,2986,1680'), palette:LIGHT('#356c92','#39759d','rgba(53,108,146,0.22)'), type:'preset', theme:'light', category:'art' },
  { id:'emerald-aurora', name:'Emerald Aurora', background:PW('1604608672516-f1b9b1d37076'), thumb:PT('1604608672516-f1b9b1d37076'), palette:DARK('#67f4dd','#a0f8ea','rgba(103,244,221,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'lilac-shore', name:'Lilac Shore', background:PW('1495785870240-c8456d5aeda2'), thumb:PT('1495785870240-c8456d5aeda2'), palette:LIGHT('#913b84','#a74498','rgba(145,59,132,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'ember-ridges', name:'Ember Ridges', background:PW('1672917585946-339e22ac54dc'), thumb:PT('1672917585946-339e22ac54dc'), palette:DARK('#e49e77','#eec2aa','rgba(228,158,119,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'mint-blossom', name:'Mint Blossom', background:PW('1598063183638-4ffe7c5f0f8d'), thumb:PT('1598063183638-4ffe7c5f0f8d'), palette:LIGHT('#347e7f','#347e7f','rgba(52,126,127,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'night-earth', name:'Night Earth', background:PW('1663427929868-3941f957bb36'), thumb:PT('1663427929868-3941f957bb36'), palette:DARK('#6791f4','#a0bbf8','rgba(103,145,244,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'fresh-snow', name:'Fresh Snow', background:PW('1585773622274-3be290c6f8f8'), thumb:PT('1585773622274-3be290c6f8f8'), palette:LIGHT('#2877a4','#216287','rgba(40,119,164,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'neon-cloud', name:'Neon Cloud', background:PW('1578185926328-db56802411f1'), thumb:PT('1578185926328-db56802411f1'), palette:DARK('#67b9f4','#a0d4f8','rgba(103,185,244,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'blossom-branch', name:'Blossom Branch', background:PW('1489537235181-fc05daed5805','rect=0,684,5054,2843'), thumb:PT('1489537235181-fc05daed5805','rect=0,684,5054,2843'), palette:LIGHT('#337299','#3b84b0','rgba(51,114,153,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'mirror-galaxy', name:'Mirror Galaxy', background:PW('1592636120953-3d2b28ebfd69','exp=-4'), thumb:PT('1592636120953-3d2b28ebfd69','exp=-4'), palette:DARK('#739fe8','#cadbf6','rgba(115,159,232,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'golden-cloud', name:'Golden Cloud', background:PW('1656410783743-d5d454efe4d7'), thumb:PT('1656410783743-d5d454efe4d7'), palette:LIGHT('#2e7e8a','#276d77','rgba(46,126,138,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'night-curve', name:'Night Curve', background:PW('1686425374911-e0d752e09806'), thumb:PT('1686425374911-e0d752e09806'), palette:DARK('#6967f4','#a2a0f8','rgba(105,103,244,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'lake-dawn', name:'Lake Dawn', background:PW('1506899619909-7dae079ba311'), thumb:PT('1506899619909-7dae079ba311'), palette:LIGHT('#956137','#7b502d','rgba(149,97,55,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'northern-lights', name:'Northern Lights', background:PW('1483347756197-71ef80e95f73','exp=-7'), thumb:PT('1483347756197-71ef80e95f73','exp=-7'), palette:DARK('#4ade80','#86efac','rgba(74,222,128,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'above-clouds', name:'Above the Clouds', background:PW('1624087180397-67cf99a7acba'), thumb:PT('1624087180397-67cf99a7acba'), palette:LIGHT('#3b5791','#4465a7','rgba(59,87,145,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'violet-summit', name:'Violet Summit', background:PW('1696832631681-b290850e5843'), thumb:PT('1696832631681-b290850e5843'), palette:DARK('#7e75e6','#dfdcf9','rgba(126,117,230,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'white-flow', name:'White Flow', background:PW('1619252584172-a83a949b6efd'), thumb:PT('1619252584172-a83a949b6efd'), palette:LIGHT('#476085','#526e98','rgba(71,96,133,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'last-light', name:'Last Light', background:PW('1580533930523-399bfb296433'), thumb:PT('1580533930523-399bfb296433'), palette:DARK('#67b4f4','#a0d0f8','rgba(103,180,244,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'emerald-sea', name:'Emerald Sea', background:PW('1505870000807-1481b8924f11'), thumb:PT('1505870000807-1481b8924f11'), palette:LIGHT('#0a8070','#0a8a78','rgba(10,128,112,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'pink-galaxy', name:'Pink Galaxy', background:PW('1519681393784-d120267933ba','exp=-9'), thumb:PT('1519681393784-d120267933ba','exp=-9'), palette:DARK('#f472b6','#f9a8d4','rgba(244,114,182,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'cloud-ocean', name:'Cloud Ocean', background:PW('1547737694-af7c0238463b'), thumb:PT('1547737694-af7c0238463b'), palette:LIGHT('#a34a29','#934325','rgba(163,74,41,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'neon-ribbon', name:'Neon Ribbon', background:PW('1654198340681-a2e0fc449f1b'), thumb:PT('1654198340681-a2e0fc449f1b'), palette:DARK('#7370eb','#a8a5f3','rgba(115,112,235,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'quiet-valley', name:'Quiet Valley', background:PW('1508108712903-49b7ef9b1df8'), thumb:PT('1508108712903-49b7ef9b1df8'), palette:LIGHT('#3a7792','#346b84','rgba(58,119,146,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'velvet-cloud', name:'Velvet Cloud', background:PW('1774413971070-a36398e10d5a'), thumb:PT('1774413971070-a36398e10d5a'), palette:DARK('#7181ea','#b4bcf4','rgba(113,129,234,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'spring-blossom', name:'Spring Blossom', background:PW('1588822292875-4c4df252787b','rect=1030,559,4122,2318'), thumb:PT('1588822292875-4c4df252787b','rect=1030,559,4122,2318'), palette:LIGHT('#246d99','#2776a5','rgba(36,109,153,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'fire-ridge', name:'Fire Ridge', background:PW('1546702954-b2bbe07fc187'), thumb:PT('1546702954-b2bbe07fc187'), palette:DARK('#69bff2','#a1d7f7','rgba(105,191,242,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'cotton-sky', name:'Cotton Sky', background:PW('1779380033776-ca3c5e64c893'), thumb:PT('1779380033776-ca3c5e64c893'), palette:LIGHT('#db2777','#ec4899','rgba(219,39,119,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'red-giant', name:'Red Giant', background:PW('1654263391025-4c4809a37f5c'), thumb:PT('1654263391025-4c4809a37f5c'), palette:DARK('#e07d70','#ebaba3','rgba(224,125,112,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'calm-surf', name:'Calm Surf', background:PW('1624301749445-0404d5f42cf4'), thumb:PT('1624301749445-0404d5f42cf4'), palette:LIGHT('#376595','#3f75ab','rgba(55,101,149,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'violet-wave', name:'Violet Wave', background:PW('1637825891028-564f672aa42c'), thumb:PT('1637825891028-564f672aa42c'), palette:DARK('#8e67f4','#b8a0f8','rgba(142,103,244,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'sunrise-flight', name:'Sunrise Flight', background:PW('1520185910289-6d3713d2dc44'), thumb:PT('1520185910289-6d3713d2dc44'), palette:LIGHT('#2b66b6','#2e6dc2','rgba(43,102,182,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'emerald-world', name:'Emerald World', background:PW('1657586640569-4a3d4577328c'), thumb:PT('1657586640569-4a3d4577328c'), palette:DARK('#6c93f4','#a5bdf8','rgba(108,147,244,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'pink-alps', name:'Pink Alps', background:PW('1503079789711-148472409b63'), thumb:PT('1503079789711-148472409b63'), palette:LIGHT('#306e83','#34778e','rgba(48,110,131,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'crescent-dusk', name:'Crescent Dusk', background:PW('1614989799749-6c1e704dca56'), thumb:PT('1614989799749-6c1e704dca56'), palette:DARK('#c4b5fd','#ddd6fe','rgba(196,181,253,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'autumn-mirror', name:'Autumn Mirror', background:PW('1571564756948-51c10b7f058e','rect=0,0,4143,2330'), thumb:PT('1571564756948-51c10b7f058e','rect=0,0,4143,2330'), palette:LIGHT('#2868a9','#2b6fb6','rgba(40,104,169,0.22)'), type:'preset', theme:'light', category:'ethereal' },
  { id:'ember-valley', name:'Ember Valley', background:PW('1514227765494-1bbd6ba05916','exp=-6'), thumb:PT('1514227765494-1bbd6ba05916','exp=-6'), palette:DARK('#5eb9f3','#97d2f7','rgba(94,185,243,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'pale-dawn', name:'Pale Dawn', background:PW('1670191827833-076ac6a437ec'), thumb:PT('1670191827833-076ac6a437ec'), palette:LIGHT('#3c68a4','#406fb0','rgba(60,104,164,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'painted-sea', name:'Painted Sea', background:PW('1775313088881-649b8d9dc7d8'), thumb:PT('1775313088881-649b8d9dc7d8'), palette:LIGHT('#7c611d','#886a20','rgba(124,97,29,0.22)'), type:'preset', theme:'light', category:'art' },
  { id:'power-lines', name:'Power Lines', background:PW('1754495121366-c93faf7acd1a','rect=0,183,4001,2250'), thumb:PT('1754495121366-c93faf7acd1a','rect=0,183,4001,2250'), palette:DARK('#7590f5','#aebef9','rgba(117,144,245,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'rose-peak', name:'Rose Peak', background:PW('1614450770504-8fe221e74881'), thumb:PT('1614450770504-8fe221e74881'), palette:LIGHT('#246b99','#2773a5','rgba(36,107,153,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'edge-of-space', name:'Edge of Space', background:PW('1534996858221-380b92700493'), thumb:PT('1534996858221-380b92700493'), palette:DARK('#5eacf3','#97caf7','rgba(94,172,243,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'pink-folds', name:'Pink Folds', background:PW('1637611331620-51149c7ceb94'), thumb:PT('1637611331620-51149c7ceb94'), palette:LIGHT('#883b91','#8f3e98','rgba(136,59,145,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'night-horizon', name:'Night Horizon', background:PW('1760627529541-b7f2a79fa283'), thumb:PT('1760627529541-b7f2a79fa283'), palette:DARK('#6295f3','#9bbbf8','rgba(98,149,243,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'dawn-mist', name:'Dawn Mist', background:PW('1772089003225-6eccf98ddbf9'), thumb:PT('1772089003225-6eccf98ddbf9'), palette:LIGHT('#276ba5','#2a73b2','rgba(39,107,165,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'tokyo-glow', name:'Tokyo Glow', background:PW('1606044466411-207a9a49711f','rect=0,0,7360,4140'), thumb:PT('1606044466411-207a9a49711f','rect=0,0,7360,4140'), palette:DARK('#5eb1f3','#97cdf7','rgba(94,177,243,0.28)'), type:'preset', theme:'dark', category:'city' },
  { id:'lilac-peaks', name:'Lilac Peaks', background:PW('1684971551031-11cb16320bc6'), thumb:PT('1684971551031-11cb16320bc6'), palette:LIGHT('#2d52be','#2f57ca','rgba(45,82,190,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'violet-hour', name:'Violet Hour', background:PW('1672327339029-50bd8f56b4e1'), thumb:PT('1672327339029-50bd8f56b4e1'), palette:DARK('#6794f4','#a0bcf8','rgba(103,148,244,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'quiet-torii', name:'Quiet Torii', background:PW('1651910853503-b77731a6e718','rect=0,657,2611,1469'), thumb:PT('1651910853503-b77731a6e718','rect=0,657,2611,1469'), palette:LIGHT('#4d688f','#526f98','rgba(77,104,143,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'teal-tide', name:'Teal Tide', background:PW('1655841439659-0afc60676b70','rect=480,0,5100,2869'), thumb:PT('1655841439659-0afc60676b70','rect=480,0,5100,2869'), palette:DARK('#70d3e0','#a3e3eb','rgba(112,211,224,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'painted-clouds', name:'Painted Clouds', background:PW('vector-1780862435208-cacb37f27862'), thumb:PT('vector-1780862435208-cacb37f27862'), palette:LIGHT('#206d88','#237795','rgba(32,109,136,0.22)'), type:'preset', theme:'light', category:'anime' },
  { id:'dark-planet', name:'Dark Planet', background:PW('1662413915284-d190cfe0f99f'), thumb:PT('1662413915284-d190cfe0f99f'), palette:DARK('#8ea4c2','#b6c4d8','rgba(142,164,194,0.28)'), type:'preset', theme:'dark', category:'space' },
  { id:'golden-mist', name:'Golden Mist', background:PW('1784231882494-5450ad619de9'), thumb:PT('1784231882494-5450ad619de9'), palette:LIGHT('#885d20','#956623','rgba(136,93,32,0.22)'), type:'preset', theme:'light', category:'ethereal' },
  { id:'red-light', name:'Red Light', background:PW('1754495121532-abe3a57df8b2','rect=0,245,4959,2790'), thumb:PT('1754495121532-abe3a57df8b2','rect=0,245,4959,2790'), palette:DARK('#5e95f3','#97baf7','rgba(94,149,243,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'lone-sail', name:'Lone Sail', background:PW('1742673506753-b286d4c0a120','rect=0,329,3065,1724'), thumb:PT('1742673506753-b286d4c0a120','rect=0,329,3065,1724'), palette:LIGHT('#915822','#9d5f25','rgba(145,88,34,0.22)'), type:'preset', theme:'light', category:'art' },
  { id:'violet-moon', name:'Violet Moon', background:PW('1698336766267-1cd296708652','rect=0,812,6000,3375&exp=-4'), thumb:PT('1698336766267-1cd296708652','rect=0,812,6000,3375&exp=-4'), palette:DARK('#9288f6','#c2bdfa','rgba(146,136,246,0.28)'), type:'preset', theme:'dark', category:'sky' },
  { id:'blue-hollow', name:'Blue Hollow', background:PW('1549321495-305eb13f8aa9'), thumb:PT('1549321495-305eb13f8aa9'), palette:LIGHT('#2b66b6','#2e6dc2','rgba(43,102,182,0.22)'), type:'preset', theme:'light', category:'nature' },
  { id:'taipei-night', name:'Taipei Night', background:PW('1599578705716-8d3d9246f53b'), thumb:PT('1599578705716-8d3d9246f53b'), palette:DARK('#5eb7f3','#97d0f7','rgba(94,183,243,0.28)'), type:'preset', theme:'dark', category:'city' },
  { id:'rose-cloudline', name:'Rose Cloudline', background:PW('1514315153150-cd7d8d716178'), thumb:PT('1514315153150-cd7d8d716178'), palette:LIGHT('#ae4629','#ba4b2c','rgba(174,70,41,0.22)'), type:'preset', theme:'light', category:'sky' },
  { id:'teal-dusk', name:'Teal Dusk', background:PW('1625472603525-6b77bfed6165'), thumb:PT('1625472603525-6b77bfed6165'), palette:DARK('#5ec8f3','#97dbf7','rgba(94,200,243,0.28)'), type:'preset', theme:'dark', category:'nature' },
  { id:'paris-dusk', name:'Paris Dusk', background:PW('1667271331041-0454c9f5902e','rect=0,995,3707,2085'), thumb:PT('1667271331041-0454c9f5902e','rect=0,995,3707,2085'), palette:LIGHT('#2d4fbe','#2f54ca','rgba(45,79,190,0.22)'), type:'preset', theme:'light', category:'city' },
  { id:'golden-fuji', name:'Golden Fuji', background:PW('1578134260566-d4083893996a','exp=-3'), thumb:PT('1578134260566-d4083893996a','exp=-3'), palette:DARK('#f3a35e','#f7c497','rgba(243,163,94,0.28)'), type:'preset', theme:'dark', category:'japan' },
  { id:'soft-orbs', name:'Soft Orbs', background:PW('1717913521932-358a54d4d1d4'), thumb:PT('1717913521932-358a54d4d1d4'), palette:LIGHT('#2d4ebe','#2f54ca','rgba(45,78,190,0.22)'), type:'preset', theme:'light', category:'abstract' },
  { id:'falling-star', name:'Falling Star', background:PW('vector-1775288328811-cdc2b39ee20a','rect=0,605,2765,1555'), thumb:PT('vector-1775288328811-cdc2b39ee20a','rect=0,605,2765,1555'), palette:DARK('#cd71f4','#e1aaf9','rgba(205,113,244,0.28)'), type:'preset', theme:'dark', category:'anime' },
  { id:'pale-fuji', name:'Pale Fuji', background:PW('1623065181339-30afa3c4121f','rect=0,353,5930,3335'), thumb:PT('1623065181339-30afa3c4121f','rect=0,353,5930,3335'), palette:LIGHT('#995338','#a4593c','rgba(153,83,56,0.22)'), type:'preset', theme:'light', category:'japan' },
  { id:'black-silk', name:'Black Silk', background:PW('1678366633407-7f49da199a42'), thumb:PT('1678366633407-7f49da199a42'), palette:DARK('#8ea4c2','#b6c4d8','rgba(142,164,194,0.28)'), type:'preset', theme:'dark', category:'abstract' },
  { id:'summer-sky', name:'Summer Sky', background:PW('1779141262314-9f96e2fffaf9'), thumb:PT('1779141262314-9f96e2fffaf9'), palette:LIGHT('#256c9d','#2874a9','rgba(37,108,157,0.22)'), type:'preset', theme:'light', category:'anime' },
  { id:'frost-lake', name:'Frost Lake', background:PW('1671485927315-f56c7a65a051'), thumb:PT('1671485927315-f56c7a65a051'), palette:LIGHT('#3f67ac','#436eb7','rgba(63,103,172,0.22)'), type:'preset', theme:'light', category:'ethereal' },
  { id:'midnight-wash', name:'Midnight Wash', background:PW('1690480150509-b2306320b11c'), thumb:PT('1690480150509-b2306320b11c'), palette:DARK('#5e9cf3','#97bff7','rgba(94,156,243,0.28)'), type:'preset', theme:'dark', category:'art' },
  // ── Live wallpapers. First two: ESA/Hubble videos (CC BY 4.0: the credit must stay visible). The still is the first frame of the video. A changed video needs a new file name. ──
  { id:'live-trifid', name:'Trifid Nebula', background:LIVE_STILL('trifid'), thumb:'/live/trifid-thumb.jpg', live:'trifid-1.mp4', palette:DARK('#6f9df0','#a3c0f6','rgba(111,157,240,0.28)'), type:'preset', theme:'dark', category:'space',
    credit:{ text:'Video: NASA, ESA, STScI, Leah Hustak (STScI), Christian Nieves (STScI). Image Processing: J. DePasquale (STScI), A. Pagan (STScI). Contributors: Subaru Telescope, R. Gendler. Acknowledgement: G. Bacon (STScI), J. Muzerolle (STScI), F. Summers (STScI). CC BY 4.0, shortened and looped', url:'https://esahubble.org/videos/heic2608d/' } },
  { id:'live-bubble', name:'Bubble Nebula', background:LIVE_STILL('bubble'), thumb:'/live/bubble-thumb.jpg', live:'bubble-1.mp4', palette:DARK('#4fb3d9','#8fd0e8','rgba(79,179,217,0.28)'), type:'preset', theme:'dark', category:'space',
    credit:{ text:'Video: ESA/Hubble. CC BY 4.0, shortened and looped', url:'https://esahubble.org/videos/heic1608c/' } },
  // Mixkit videos (Mixkit Stock Video Free License, only items marked "Free"). Mixkit agreed to this use, as confirmed by the project owner on 2026-12-30.
  { id:'live-matterhorn', name:'Matterhorn Night', background:LIVE_STILL('matterhorn'), thumb:'/live/matterhorn-thumb.jpg', live:'matterhorn-1.mp4', palette:DARK('#e0a15a','#f0c48f','rgba(224,161,90,0.28)'), type:'preset', theme:'dark', category:'nature',
    credit:{ text:'Video: Mixkit, slowed and looped', url:'https://mixkit.co/free-stock-video/matterhorn-mountain-landscape-4281/' } },
  { id:'live-dune', name:'Golden Dune', background:LIVE_STILL('dune'), thumb:'/live/dune-thumb.jpg', live:'dune-1.mp4', palette:DARK('#e8a04c','#f4c585','rgba(232,160,76,0.28)'), type:'preset', theme:'dark', category:'nature',
    credit:{ text:'Video: Mixkit, looped', url:'https://mixkit.co/free-stock-video/dunes-in-the-sahara-desert-4149/' } },
  // Animated by us from one photo each (Unsplash License): every movement is calculated, so the end meets the start exactly.
  { id:'live-forest', name:'Misty Forest', background:LIVE_STILL('forest'), thumb:'/live/forest-thumb.jpg', live:'forest-1.mp4', palette:DARK('#8cc152','#b5dc86','rgba(140,193,82,0.28)'), type:'preset', theme:'dark', category:'nature',
    credit:{ text:'Animated from a photo by zhang kaiyv, Unsplash', url:'https://unsplash.com/photos/FmyIBz2JDHU' } },
  { id:'live-city-drive', name:'City Drive', background:LIVE_STILL('city-drive'), thumb:'/live/city-drive-thumb.jpg', live:'city-drive-1.mp4', palette:DARK('#f08a4b','#f7b48a','rgba(240,138,75,0.28)'), type:'preset', theme:'dark', category:'city',
    credit:{ text:'Animated from a photo by Jannes Glas, Unsplash', url:'https://unsplash.com/photos/87royqk4t6o' } },
  { id:'live-desert-wind', name:'Desert Wind', background:LIVE_STILL('desert-wind'), thumb:'/live/desert-wind-thumb.jpg', live:'desert-wind-1.mp4', palette:DARK('#e0926a','#f0b899','rgba(224,146,106,0.28)'), type:'preset', theme:'dark', category:'nature',
    credit:{ text:'Animated from a photo by NEOM, Unsplash', url:'https://unsplash.com/photos/UuzkCF-jmPY' } },
  { id:'blue-wash', name:'Blue Wash', background:PW('1629654858857-615c2c8be8a8'), thumb:PT('1629654858857-615c2c8be8a8'), palette:LIGHT('#266ba1','#2973ae','rgba(38,107,161,0.22)'), type:'preset', theme:'light', category:'art' },
]

/** Wallpapers that were taken out and the one that comes closest, so nobody's page falls back to the default or flips between light and dark. */
const REPLACED: Record<string, string> = {
  'deep-blue': 'blue-orbit', 'violet-haze': 'violet-wave', 'tokyo-tower': 'tokyo-glow', 'meguro-nights': 'tokyo-glow',
  'lavender-glow': 'lilac-shore', 'white-dunes': 'pearl-silk', 'sakura-mirror': 'mint-blossom', 'torii-forest': 'fuji-sakura',
  'sakura-sky': 'blossom-branch', 'grad-midnight': 'night-horizon', 'grad-galaxy': 'violet-wave', 'grad-ember': 'torii-sunset',
  'grad-aurora': 'teal-tide', 'city-afterglow': 'venice-night', 'fuji-night': 'golden-fuji', 'coral-sky': 'coral-moon',
  'rose-aurora': 'northern-lights', 'lone-tree': 'frost-lake', 'star-ridge': 'mirror-galaxy', 'pearl-sphere': 'soft-orbs',
  'alpine-village': 'volcano-night', 'snow-drift': 'white-flow', 'soft-prism': 'night-curve', 'paper-hills': 'pearl-silk',
  'aurora-peak': 'emerald-aurora', 'aurora-lake': 'emerald-aurora', 'milky-ridge': 'pink-galaxy', 'magenta-wave': 'violet-wave',
  'misty-pines': 'violet-hour', 'neon-alley': 'tokyo-glow', 'cloud-nine': 'pale-dawn', 'rose-horizon': 'desert-sun',
  'soft-peach': 'pale-dawn', 'blush-wave': 'pink-folds', 'fuji-pagoda': 'fuji-sakura', 'fuji-blossom': 'fuji-sakura',
  'sakura-pink': 'spring-blossom', 'aurora-mesh': 'planet-rise', 'grad-sunset': 'torii-sunset', 'grad-ocean': 'night-horizon',
  'grad-nebula': 'violet-wave', 'grad-lagoon': 'teal-tide', 'grad-dusk': 'crescent-glow', 'grad-pearl': 'pale-dawn',
  'grad-peach': 'desert-sun', 'grad-cloud': 'blue-wash', 'grad-rose': 'pink-folds', 'grad-mint': 'mint-blossom',
  'grad-sunlit': 'golden-mist',
}
/** A built-in wallpaper by its id, also by the id of one that is gone. */
export const presetById = (id: string): WallpaperEntry | undefined => PRESETS.find(p => p.id === (REPLACED[id] ?? id))

let themeApplyHook: ((e: WallpaperEntry) => void) | null = null
export function onUserWallpaperRestored(fn: (e: WallpaperEntry) => void): void { themeApplyHook = fn }

/**
 * boot.js paints this before the app loads: a small blurred preview that wallpaperAdaptive saves once the image has been read.
 */
const KEY_BOOT_BG = 'scopiel_boot_bg'
const KEY_LQIP    = 'scopiel_lqip'
function rememberBoot(entry: WallpaperEntry): void {
  try {
    const map = JSON.parse(localStorage.getItem(KEY_LQIP) || '{}') as Record<string, string>
    const lqip = map[entry.id]
    if (lqip) localStorage.setItem(KEY_BOOT_BG, `url("${lqip}") center/cover no-repeat`)
    // no preview yet (first time this photo is shown): keep the previous one, unless it is a gradient from before they were taken out
    else if (!localStorage.getItem(KEY_BOOT_BG)?.startsWith('url(')) localStorage.removeItem(KEY_BOOT_BG)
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
    void tidyLiveVideos(PRESETS.flatMap(p => p.live ?? []))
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
      type: 'custom', theme: 'dark', category: 'art',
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
    void liveWallpaper.show(entry).catch(e => logger.debug('Wallpaper', 'Live video not available, still picture only', e))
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
      void liveWallpaper.show(entry).catch(e => {
        logger.warn('Wallpaper', 'Live video could not be loaded', e)
        if (my === this.fadeToken) toastManager.warning('The live video could not be loaded, so you see its still picture. It is tried again when you open a new tab.')
      })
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
        type: 'custom', theme: 'dark', category: 'art',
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
