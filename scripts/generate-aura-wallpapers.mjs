// Original dark "aura" character wallpapers (generic archetypes — no existing characters).
// Run: node scripts/generate-aura-wallpapers.mjs   → public/wallpapers/aura-*.svg
import { mkdirSync, writeFileSync } from 'fs'

const W = 1920, H = 1080
mkdirSync('public/wallpapers', { recursive: true })

let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const R = (a, b) => a + rnd() * (b - a)
const f = (n) => n.toFixed(1)

const svg = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs>${body}</svg>`
const grad = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`
const glow = (id, c, o = 1) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset=".55" stop-color="${c}" stop-opacity="${o * 0.35}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`
const blur = (id, s) => `<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${s}"/></filter>`

const stars = (n, maxY) => Array.from({ length: n }, () => `<circle cx="${f(R(0, W))}" cy="${f(R(0, maxY))}" r="${f(R(.6, 1.7))}" fill="#fff" opacity="${f(R(.25, .9))}"/>`).join('')
const embers = (cx, cy, n, color, spread = 420) => Array.from({ length: n }, () => {
  const a = R(0, Math.PI * 2), d = R(60, spread), x = cx + Math.cos(a) * d * 1.2, y = cy - Math.abs(Math.sin(a)) * d * 1.4 - R(0, 120)
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(R(1.5, 5))}" fill="${color}" opacity="${f(R(.35, .95))}"/>`
}).join('')

/** Rising aura flames + a soft halo behind a figure standing at (x, y) (feet). */
const aura = (x, y, h, color, color2) => {
  let flames = ''
  for (let i = 0; i < 16; i++) {
    const bx = x + R(-h * .34, h * .34), top = y - h * R(.9, 1.55), w = R(18, 54)
    flames += `<path d="M${f(bx - w)},${f(y)} Q${f(bx - w * .2)},${f(y - h * .55)} ${f(bx + R(-30, 30))},${f(top)} Q${f(bx + w * .5)},${f(y - h * .5)} ${f(bx + w)},${f(y)} Z" fill="${i % 2 ? color : color2}" opacity="${f(R(.16, .38))}"/>`
  }
  return `<ellipse cx="${x}" cy="${f(y - h * .5)}" rx="${f(h * .78)}" ry="${f(h * .95)}" fill="url(#aura)" filter="url(#bl)"/>
          <g filter="url(#bl2)">${flames}</g>`
}

const rim = (c) => `stroke="${c}" stroke-width="2.4" stroke-opacity=".7"`

/* ── Characters (all original, drawn from behind as dark silhouettes with rim light) ─── */
const swordsman = (x, y, s, body, blade, rimc, hat = false) => `<g transform="translate(${x},${y}) scale(${s})">
  <path d="M-16,0 L-12,-110 L-4,-110 L-2,0 Z M6,0 L8,-110 L16,-110 L18,0 Z" fill="${body}"/>
  <path d="M-34,-98 Q-58,-30 -80,0 L62,0 Q46,-60 34,-98 Q0,-86 -34,-98 Z" fill="${body}" ${rim(rimc)}/>
  <path d="M-30,-98 Q-44,-190 -26,-236 Q0,-250 26,-236 Q42,-190 30,-98 Z" fill="${body}" ${rim(rimc)}/>
  <ellipse cx="0" cy="-272" rx="26" ry="30" fill="${body}" ${rim(rimc)}/>
  ${hat ? `<path d="M-64,-290 Q0,-332 64,-290 Q0,-282 -64,-290 Z" fill="${body}" ${rim(rimc)}/><path d="M-26,-296 Q0,-352 26,-296 Z" fill="${body}"/>` : `<path d="M-26,-282 Q-72,-258 -124,-284 Q-86,-246 -36,-250 Z" fill="${blade}"/>`}
  <path d="M-8,-250 L196,-414 L202,-406 L2,-236 Z" fill="${blade}"/>
  <rect x="-16" y="-246" width="34" height="6" rx="3" fill="${body}" transform="rotate(-38 0 -246)"/>
</g>`

const ninja = (x, y, s, body, scarf, rimc) => `<g transform="translate(${x},${y}) scale(${s})">
  <path d="M-16,0 L-12,-104 L-4,-104 L-2,0 Z M6,0 L8,-104 L16,-104 L18,0 Z" fill="${body}"/>
  <path d="M-28,-98 L-34,-214 Q0,-232 34,-214 L28,-98 Z" fill="${body}" ${rim(rimc)}/>
  <ellipse cx="0" cy="-252" rx="25" ry="28" fill="${body}" ${rim(rimc)}/>
  <path d="M-22,-262 L22,-262" stroke="${scarf}" stroke-width="7" stroke-linecap="round"/>
  <path d="M-26,-238 Q-70,-226 -130,-262 Q-76,-210 -26,-222 Z" fill="${scarf}"/>
  <path d="M-30,-214 L-92,-150 L-70,-146 L-26,-188 Z" fill="${body}" ${rim(rimc)}/>
  <path d="M-94,-152 L-128,-176 L-120,-148 Z" fill="${scarf}"/>
</g>`

const captain = (x, y, s, body, accent, rimc) => `<g transform="translate(${x},${y}) scale(${s})">
  <path d="M-16,0 L-12,-110 L-4,-110 L-2,0 Z M6,0 L8,-110 L16,-110 L18,0 Z" fill="${body}"/>
  <path d="M-36,-104 Q-76,-60 -100,0 L68,0 Q52,-60 36,-104 Q0,-92 -36,-104 Z" fill="${body}" ${rim(rimc)}/>
  <path d="M-32,-104 L-38,-222 Q0,-242 38,-222 L32,-104 Z" fill="${body}" ${rim(rimc)}/>
  <ellipse cx="0" cy="-262" rx="26" ry="29" fill="${body}" ${rim(rimc)}/>
  <ellipse cx="0" cy="-286" rx="62" ry="12" fill="${accent}"/><path d="M-30,-286 Q0,-336 30,-286 Z" fill="${accent}"/>
  <path d="M-30,-290 L30,-290" stroke="${body}" stroke-width="6"/>
  <path d="M36,-200 Q86,-170 84,-124" stroke="${body}" stroke-width="16" fill="none" stroke-linecap="round"/>
</g>`

const scout = (x, y, s, body, cape, rimc) => `<g transform="translate(${x},${y}) scale(${s})">
  <path d="M-16,0 L-12,-112 L-4,-112 L-2,0 Z M6,0 L8,-112 L16,-112 L18,0 Z" fill="${body}"/>
  <path d="M-36,-224 Q-110,-150 -122,-6 Q-60,-44 -30,-100 Z" fill="${cape}" ${rim(rimc)}/>
  <path d="M-30,-108 L-36,-228 Q0,-246 36,-228 L30,-108 Z" fill="${body}" ${rim(rimc)}/>
  <ellipse cx="0" cy="-264" rx="24" ry="27" fill="${body}" ${rim(rimc)}/>
  <path d="M-30,-228 L-96,-264 M30,-228 L98,-268" stroke="${body}" stroke-width="13" stroke-linecap="round"/>
  <path d="M-96,-264 L-118,-352 L-106,-352 L-84,-266 Z M98,-268 L130,-356 L118,-358 L88,-270 Z" fill="${cape}" opacity=".95"/>
</g>`

/** Mischievous witch: pointed hat, flowing hair, cheeky pose with a glowing orb. */
const witch = (x, y, s, body, hair, orb, rimc) => `<g transform="translate(${x},${y}) scale(${s})">
  <path d="M-15,0 L-13,-112 L-6,-112 L-4,0 Z M5,0 L7,-112 L14,-112 L16,0 Z" fill="${body}"/>
  <path d="M-34,-108 Q-62,-40 -84,0 L70,0 Q52,-52 34,-108 Q0,-94 -34,-108 Z" fill="${body}" ${rim(rimc)}/>
  <path d="M-30,-108 L-34,-200 Q0,-216 34,-200 L30,-108 Z" fill="${body}" ${rim(rimc)}/>
  <ellipse cx="0" cy="-238" rx="26" ry="29" fill="${body}" ${rim(rimc)}/>
  <path d="M-28,-244 Q-60,-232 -96,-190 Q-120,-150 -150,-132 Q-104,-142 -78,-176 Q-46,-168 -30,-206 Z" fill="${hair}" ${rim(rimc)}/>
  <ellipse cx="0" cy="-262" rx="58" ry="11" fill="${body}" ${rim(rimc)}/><path d="M-26,-264 Q-10,-340 52,-372 Q8,-330 26,-264 Z" fill="${body}" ${rim(rimc)}/>
  <path d="M26,-196 Q78,-190 100,-232" stroke="${body}" stroke-width="13" fill="none" stroke-linecap="round"/>
  <circle cx="104" cy="-246" r="30" fill="url(#orb)"/><circle cx="104" cy="-246" r="12" fill="${orb}"/>
</g>`

/** Trickster girl: cat ears, long ponytail and a mischievous stance (hands behind her head). */
const trickster = (x, y, s, body, hair, accent, rimc) => `<g transform="translate(${x},${y}) scale(${s})">
  <path d="M-15,0 L-13,-114 L-6,-114 L-4,0 Z M5,0 L7,-114 L14,-114 L16,0 Z" fill="${body}"/>
  <path d="M-30,-110 Q0,-96 30,-110 L34,-196 Q0,-210 -34,-196 Z" fill="${body}" ${rim(rimc)}/>
  <ellipse cx="0" cy="-232" rx="26" ry="29" fill="${body}" ${rim(rimc)}/>
  <path d="M-22,-250 L-34,-292 L-8,-262 Z M22,-250 L34,-292 L8,-262 Z" fill="${body}" ${rim(rimc)}/>
  <path d="M-26,-250 Q0,-266 26,-250 L24,-276 Q0,-292 -24,-276 Z" fill="${hair}"/>
  <path d="M20,-236 Q96,-236 118,-176 Q132,-120 96,-70 Q120,-120 96,-168 Q70,-206 22,-210 Z" fill="${hair}" ${rim(rimc)}/>
  <path d="M-34,-196 Q-70,-226 -52,-262 M34,-196 Q70,-226 52,-262" stroke="${body}" stroke-width="12" fill="none" stroke-linecap="round"/>
  <path d="M-18,-110 Q-70,-70 -92,-84 Q-62,-60 -28,-70 Z" fill="${accent}" opacity=".9"/>
  <path d="M28,-110 Q70,-60 50,0 Q84,-40 56,-100 Z" fill="${hair}" opacity=".9"/>
</g>`

const ridge = (baseY, amp, color) => {
  let d = `M0,${H} L0,${f(baseY)}`
  for (let x = 0; x <= W + 40; x += 40) d += ` L${x},${f(baseY + Math.sin(x / 210) * amp + R(-amp / 6, amp / 6))}`
  return `<path d="${d} L${W},${H} Z" fill="${color}"/>`
}
const cloud = (cx, cy, w, h, light, shade, op = 1) => {
  let s = ''
  for (let i = 0; i < 8; i++) {
    const x = cx + R(-w / 2, w / 2), y = cy + R(-h / 3, h / 3), rx = R(w * .16, w * .3), ry = R(h * .4, h * .7)
    s += `<ellipse cx="${f(x)}" cy="${f(y + ry * .25)}" rx="${f(rx)}" ry="${f(ry)}" fill="${shade}"/><ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx * .95)}" ry="${f(ry * .8)}" fill="${light}"/>`
  }
  return `<g opacity="${op}">${s}</g>`
}
const slashes = (color, n = 5) => Array.from({ length: n }, () => {
  const x = R(300, 1600), y = R(150, 700), l = R(160, 420), a = R(-.9, -.3)
  return `<path d="M${f(x)},${f(y)} L${f(x + Math.cos(a) * l)},${f(y + Math.sin(a) * l)}" stroke="${color}" stroke-width="${f(R(1.5, 4))}" stroke-linecap="round" opacity="${f(R(.25, .6))}"/>`
}).join('')

const common = (c1, c2) => glow('aura', c1, .9) + glow('orb', c2, 1) + blur('bl', 40) + blur('bl2', 9)

const out = {}

// 1 ── Crimson Moon (swordsman, red aura)
seed = 301
out['crimson-moon'] = svg(grad('sky', [[0, '#0a0206'], [0.55, '#3a0b1d'], [1, '#8a1f33']]) + glow('m', '#ffd9d0', 1) + common('#ff2d55', '#ff8a9b'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(120, 520)}
   <circle cx="960" cy="420" r="440" fill="url(#m)" opacity=".5"/><circle cx="960" cy="420" r="210" fill="#ffe9e0"/>
   ${cloud(380, 330, 760, 90, '#7a2038', '#3d0f1f', .8)}${cloud(1560, 520, 760, 90, '#7a2038', '#3d0f1f', .8)}
   ${ridge(880, 50, '#1d060f')}${ridge(950, 36, '#0e0307')}
   ${aura(960, 930, 380, '#ff2d55', '#ff7a3d')}${embers(960, 760, 70, '#ff6b81')}${slashes('#ff9aa8')}
   ${swordsman(960, 940, 1.6, '#06020a', '#ff3b5c', '#ff9aa8')}`)

// 2 ── Violet Storm (swordsman variant, purple aura, lightning)
seed = 317
out['violet-storm'] = svg(grad('sky', [[0, '#05030f'], [0.6, '#1c0f42'], [1, '#5b2a9e']]) + common('#a855f7', '#e9d5ff'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(160, 460)}
   ${cloud(500, 260, 900, 120, '#4a2c8a', '#241250', .9)}${cloud(1480, 320, 900, 120, '#4a2c8a', '#241250', .9)}
   <path d="M1200,0 L1130,220 L1210,230 L1090,470 L1190,480 L1040,760" stroke="#e9d5ff" stroke-width="5" fill="none" opacity=".9"/>
   <path d="M1200,0 L1130,220 L1210,230 L1090,470 L1190,480 L1040,760" stroke="#a855f7" stroke-width="16" fill="none" opacity=".35" filter="url(#bl2)"/>
   ${ridge(900, 45, '#14082e')}${ridge(965, 32, '#0a0418')}
   ${aura(620, 950, 360, '#a855f7', '#6d28d9')}${embers(620, 780, 60, '#d8b4fe')}
   ${swordsman(620, 960, 1.5, '#05020d', '#c084fc', '#d8b4fe')}`)

// 3 ── Ice Duel (swordsman variant, cyan aura, snow)
seed = 331
out['ice-blade'] = svg(grad('sky', [[0, '#020a1a'], [0.6, '#0b2a52'], [1, '#2a6fa8']]) + glow('m', '#d6f0ff', 1) + common('#38bdf8', '#bae6fd'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(200, 560)}
   <circle cx="1450" cy="300" r="320" fill="url(#m)" opacity=".5"/><circle cx="1450" cy="300" r="120" fill="#eaf7ff"/>
   ${ridge(860, 70, '#0d2a52')}${ridge(930, 48, '#08183a')}${ridge(990, 30, '#040c20')}
   ${Array.from({ length: 140 }, () => `<circle cx="${f(R(0, W))}" cy="${f(R(0, H))}" r="${f(R(1, 3.4))}" fill="#fff" opacity="${f(R(.3, .9))}"/>`).join('')}
   ${aura(1180, 960, 360, '#38bdf8', '#7dd3fc')}${embers(1180, 800, 50, '#bae6fd')}${slashes('#bae6fd')}
   ${swordsman(1180, 970, 1.5, '#020813', '#7dd3fc', '#bae6fd')}`)

// 4 ── Shadow Ninja (rooftop, magenta aura)
seed = 347
out['shadow-ninja'] = svg(grad('sky', [[0, '#06020f'], [0.5, '#2a0b52'], [1, '#a3267a']]) + glow('m', '#ffd0ec', 1) + common('#e879f9', '#f5d0fe'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(150, 480)}
   <circle cx="400" cy="300" r="300" fill="url(#m)" opacity=".5"/><circle cx="400" cy="300" r="110" fill="#fff0fa"/>
   ${cloud(1450, 380, 900, 100, '#7a2a9a', '#3a1058', .8)}
   <path d="M0,930 L0,700 L180,700 L180,640 L420,640 L420,720 L640,720 L640,930 Z" fill="#12061f"/>
   <path d="M1180,930 L1180,610 L1380,610 L1380,540 L1640,540 L1640,680 L1920,680 L1920,930 Z" fill="#12061f"/>
   <rect y="925" width="${W}" height="160" fill="#0a0414"/>
   ${aura(1500, 540, 360, '#e879f9', '#c026d3')}${embers(1500, 380, 60, '#f5d0fe')}
   ${ninja(1500, 545, 1.5, '#07030f', '#e879f9', '#f5d0fe')}`)

// 5 ── Sea King (captain with hat, golden aura, ocean)
seed = 359
out['sea-captain'] = svg(grad('sky', [[0, '#06122e'], [0.55, '#1a3a7a'], [0.85, '#f09a5a'], [1, '#ffd08a']]) + glow('s', '#ffe2a8', 1) + common('#fbbf24', '#fde68a') + grad('sea', [[0, '#0b2a5c'], [1, '#040d24']]),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(90, 320)}
   <circle cx="960" cy="760" r="520" fill="url(#s)" opacity=".75"/>
   ${cloud(460, 420, 800, 110, '#ffb98a', '#8a4a7a', .85)}${cloud(1480, 360, 860, 110, '#ffc898', '#9a527a', .85)}
   <rect y="760" width="${W}" height="320" fill="url(#sea)"/>
   ${Array.from({ length: 30 }, (_, i) => `<rect x="${f(R(0, 1700))}" y="${f(776 + i * 10)}" width="${f(R(80, 300))}" height="2.4" fill="#ffd9a0" opacity="${f(R(.12, .45))}"/>`).join('')}
   <path d="M1180,990 L1260,840 L1620,840 L1740,990 Z" fill="#07101f"/><rect x="1440" y="560" width="8" height="290" fill="#07101f"/><path d="M1448,580 L1580,690 L1448,720 Z" fill="#0d1a33"/>
   ${aura(1000, 900, 360, '#fbbf24', '#f59e0b')}${embers(1000, 740, 60, '#fde68a')}
   ${captain(1000, 910, 1.5, '#050a16', '#fbbf24', '#ffe1a0')}`)

// 6 ── Titan Scout (cape, green aura, ruined wall)
seed = 373
out['wall-scout'] = svg(grad('sky', [[0, '#050c0a'], [0.55, '#10382c'], [1, '#4a8f6a']]) + glow('m', '#e6fff0', 1) + common('#34d399', '#a7f3d0'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(120, 420)}
   <circle cx="400" cy="320" r="260" fill="url(#m)" opacity=".4"/>
   ${cloud(1400, 320, 900, 110, '#2f7a5a', '#143f30', .8)}
   <path d="M0,1080 L0,560 L260,560 L260,620 L520,620 L520,520 L760,520 L760,1080 Z" fill="#071a14"/>
   <path d="M1180,1080 L1180,640 L1400,640 L1400,580 L1640,580 L1640,700 L1920,700 L1920,1080 Z" fill="#071a14"/>
   ${ridge(940, 40, '#05120e')}
   ${aura(960, 960, 380, '#34d399', '#10b981')}${embers(960, 790, 60, '#a7f3d0')}${slashes('#a7f3d0')}
   ${scout(960, 970, 1.55, '#030a07', '#0b5c3f', '#a7f3d0')}`)

// 7 ── Cheeky Witch (mischievous girl, pink/teal aura)
seed = 389
out['cheeky-witch'] = svg(grad('sky', [[0, '#080320'], [0.55, '#2b0f5e'], [1, '#c2358a']]) + glow('m', '#fff0fa', 1) + common('#f472b6', '#67e8f9'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(220, 560)}
   <circle cx="1400" cy="300" r="300" fill="url(#m)" opacity=".5"/><circle cx="1400" cy="300" r="105" fill="#fff6fb"/>
   ${cloud(500, 520, 900, 100, '#8a3aa8', '#43125e', .8)}
   ${Array.from({ length: 14 }, () => { const x = R(100, 1800), y = R(120, 800), s = R(10, 26); return `<path d="M${f(x)},${f(y - s)} L${f(x + s * .3)},${f(y - s * .3)} L${f(x + s)},${f(y)} L${f(x + s * .3)},${f(y + s * .3)} L${f(x)},${f(y + s)} L${f(x - s * .3)},${f(y + s * .3)} L${f(x - s)},${f(y)} L${f(x - s * .3)},${f(y - s * .3)} Z" fill="#fde68a" opacity="${f(R(.5, .95))}"/>` }).join('')}
   ${ridge(930, 50, '#150727')}
   ${aura(960, 940, 380, '#f472b6', '#67e8f9')}${embers(960, 770, 80, '#fbcfe8')}
   ${witch(960, 950, 1.55, '#08031a', '#1a0b33', '#67e8f9', '#f9a8d4')}`)

// 8 ── Trickster (cat-eared girl, rooftop at dusk, gold aura)
seed = 401
out['night-trickster'] = svg(grad('sky', [[0, '#0b0a2e'], [0.5, '#4b2a8a'], [0.85, '#ff8fa8'], [1, '#ffd0a0']]) + glow('m', '#fff2d6', 1) + common('#fb7185', '#fde68a'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(150, 400)}
   <circle cx="1500" cy="400" r="330" fill="url(#m)" opacity=".5"/><circle cx="1500" cy="400" r="108" fill="#fff9ea"/>
   ${cloud(420, 470, 800, 100, '#ffb0b8', '#9a4a8a', .85)}
   <path d="M0,1080 L0,760 L220,760 L220,690 L520,690 L520,790 L800,790 L800,1080 Z" fill="#0d0820"/>
   <path d="M1100,1080 L1100,700 L1300,700 L1300,640 L1600,640 L1600,760 L1920,760 L1920,1080 Z" fill="#0d0820"/>
   ${aura(1360, 645, 340, '#fb7185', '#fbbf24')}${embers(1360, 500, 60, '#fde68a')}
   ${trickster(1360, 650, 1.45, '#08051a', '#1c1037', '#fb7185', '#ffc0cc')}`)

// 9 ── Rain Duelist (second captain/scout style, blue-white aura, rain)
seed = 419
out['rain-duelist'] = svg(grad('sky', [[0, '#04060d'], [0.6, '#141c33'], [1, '#33456e']]) + common('#93c5fd', '#e0f2fe'),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>
   ${cloud(500, 220, 1000, 130, '#2a3a60', '#141d36', .9)}${cloud(1500, 260, 1000, 130, '#2a3a60', '#141d36', .9)}
   <rect y="850" width="${W}" height="230" fill="#070b16"/><rect y="846" width="${W}" height="6" fill="#26385e" opacity=".8"/>
   ${aura(960, 880, 380, '#93c5fd', '#60a5fa')}${embers(960, 720, 50, '#e0f2fe')}
   ${swordsman(960, 890, 1.6, '#03050c', '#bfdbfe', '#e0f2fe', true)}
   ${Array.from({ length: 260 }, () => { const x = R(0, W), y = R(0, H); return `<path d="M${f(x)},${f(y)} l-10,34" stroke="#cfe2ff" stroke-width="1.4" opacity="${f(R(.15, .5))}"/>` }).join('')}`)

for (const [name, body] of Object.entries(out)) writeFileSync(`public/wallpapers/aura-${name}.svg`, body)
console.log('wrote', Object.keys(out).join(', '))
