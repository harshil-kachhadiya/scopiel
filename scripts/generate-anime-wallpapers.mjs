// Generates original anime-style scene wallpapers (SVG) into public/wallpapers/anime-*.svg
// Run: node scripts/generate-anime-wallpapers.mjs
import { mkdirSync, writeFileSync } from 'fs'

const W = 1920, H = 1080
mkdirSync('public/wallpapers', { recursive: true })

let seed = 1
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const R = (a, b) => a + rnd() * (b - a)
const f = (n) => n.toFixed(1)

const svg = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs>${body}</svg>`
const grad = (id, stops, x2 = 0, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`
const glow = (id, c, o = 0.9) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`
const blur = (id, s) => `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${s}"/></filter>`

const stars = (n, maxY, color = '#fff') => Array.from({ length: n }, () => {
  const y = R(0, maxY), o = R(0.25, 0.95) * (1 - y / (maxY * 1.3)), r = rnd() < 0.08 ? R(1.6, 2.6) : R(0.6, 1.4)
  return `<circle cx="${f(R(0, W))}" cy="${f(y)}" r="${f(r)}" fill="${color}" opacity="${f(o)}"/>`
}).join('')

/** Soft anime clouds: overlapping ellipses with a lit top edge. */
const cloud = (cx, cy, w, h, light, shade, op = 1) => {
  let s = ''
  for (let i = 0; i < 9; i++) {
    const x = cx + R(-w / 2, w / 2), y = cy + R(-h / 3, h / 3), rx = R(w * 0.16, w * 0.3), ry = R(h * 0.4, h * 0.7)
    s += `<ellipse cx="${f(x)}" cy="${f(y + ry * 0.25)}" rx="${f(rx)}" ry="${f(ry)}" fill="${shade}"/>`
    s += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx * 0.95)}" ry="${f(ry * 0.8)}" fill="${light}"/>`
  }
  return `<g opacity="${op}">${s}</g>`
}

/** Mountain / hill silhouette layer. */
const ridge = (baseY, amp, color, rough = 6, opacity = 1) => {
  let d = `M0,${H} L0,${f(baseY)}`
  const step = W / 48
  let y = baseY
  for (let x = 0; x <= W + step; x += step) { y = baseY + Math.sin(x / 210) * amp + R(-amp / rough, amp / rough); d += ` L${f(x)},${f(y)}` }
  return `<path d="${d} L${W},${H} Z" fill="${color}" opacity="${opacity}"/>`
}

/** City skyline with lit windows. */
const city = (baseY, color, win, density = 0.18, minH = 120, maxH = 420) => {
  let s = '', x = -20
  while (x < W + 20) {
    const w = R(50, 130), h = R(minH, maxH)
    s += `<rect x="${f(x)}" y="${f(baseY - h)}" width="${f(w)}" height="${f(h + 400)}" fill="${color}"/>`
    if (rnd() < 0.25) s += `<rect x="${f(x + w / 2 - 2)}" y="${f(baseY - h - R(30, 90))}" width="4" height="${f(R(30, 90))}" fill="${color}"/>`
    for (let wy = baseY - h + 16; wy < baseY - 10; wy += 22)
      for (let wx = x + 10; wx < x + w - 12; wx += 16)
        if (rnd() < density) s += `<rect x="${f(wx)}" y="${f(wy)}" width="7" height="11" rx="1" fill="${win}" opacity="${f(R(0.5, 1))}"/>`
    x += w + R(-6, 10)
  }
  return s
}

const petals = (n, color, maxY = H) => Array.from({ length: n }, () => {
  const x = R(0, W), y = R(0, maxY), s = R(5, 13), rot = R(0, 360)
  return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s)}" ry="${f(s * 0.55)}" fill="${color}" opacity="${f(R(0.45, 0.95))}" transform="rotate(${f(rot)} ${f(x)} ${f(y)})"/>`
}).join('')

const birds = (n, color) => Array.from({ length: n }, () => {
  const x = R(300, 1500), y = R(120, 420), s = R(8, 18)
  return `<path d="M${f(x - s)},${f(y)} Q${f(x - s / 2)},${f(y - s / 2)} ${f(x)},${f(y)} Q${f(x + s / 2)},${f(y - s / 2)} ${f(x + s)},${f(y)}" stroke="${color}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`
}).join('')

const scenes = {}

// 1 ── Twilight Rooftops (dark)
seed = 11
scenes['twilight-rooftops'] = svg(
  grad('sky', [[0, '#1b1b4b'], [0.35, '#5b3a8c'], [0.65, '#d4628f'], [0.85, '#ff9a6b'], [1, '#ffd08a']]) + glow('sun', '#ffe2a8', 1) + blur('b', 60),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(120, 330)}
   <circle cx="1380" cy="700" r="520" fill="url(#sun)" opacity=".7"/>
   ${cloud(480, 520, 700, 120, '#ffb3a1', '#9b4b8e', .85)}${cloud(1500, 430, 800, 110, '#ffc9a8', '#a8508f', .8)}${cloud(900, 640, 900, 90, '#ffd6a8', '#c2608a', .7)}
   ${birds(7, '#2a1740')}
   ${city(900, '#1a1030', '#ffd68a', .12, 140, 380)}
   ${city(1010, '#0e0a1f', '#ffcf7a', .2, 100, 300)}
   <path d="M0,300 Q480,${520} 960,330 T1920,360" stroke="#120a22" stroke-width="3" fill="none" opacity=".85"/>
   <path d="M0,330 Q480,${560} 960,360 T1920,395" stroke="#120a22" stroke-width="2.4" fill="none" opacity=".7"/>`)

// 2 ── Moonlit Torii (dark)
seed = 23
scenes['moonlit-torii'] = svg(
  grad('sky', [[0, '#050a22'], [0.55, '#14265a'], [1, '#2a4f8f']]) + glow('moon', '#cfe6ff', 1) + grad('water', [[0, '#0f2552'], [1, '#050b24']]) + blur('b', 5),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(260, 560)}
   <circle cx="1240" cy="330" r="330" fill="url(#moon)" opacity=".75"/>
   <circle cx="1240" cy="330" r="118" fill="#f4f9ff"/><circle cx="1215" cy="305" r="22" fill="#d5e3f5"/><circle cx="1270" cy="352" r="30" fill="#dbe8f8"/><circle cx="1262" cy="290" r="14" fill="#d9e6f6"/>
   ${cloud(700, 300, 600, 70, '#27447f', '#162b5c', .8)}${cloud(1650, 470, 700, 60, '#2a4a86', '#18305f', .7)}
   ${ridge(660, 70, '#0b1740', 8)}${ridge(720, 50, '#07102e', 10)}
   <rect y="760" width="${W}" height="320" fill="url(#water)"/>
   <ellipse cx="1240" cy="860" rx="70" ry="120" fill="url(#moon)" opacity=".55"/><ellipse cx="1240" cy="800" rx="46" ry="16" fill="#e8f3ff" opacity=".45"/>
   ${Array.from({ length: 26 }, (_, i) => `<rect x="${f(R(300, 1700))}" y="${f(780 + i * 11)}" width="${f(R(60, 220))}" height="2" fill="#7fa7e6" opacity="${f(R(.12, .4))}"/>`).join('')}
   <g fill="#050816">
     <rect x="520" y="470" width="30" height="330"/><rect x="800" y="470" width="30" height="330"/>
     <path d="M470,470 Q660,430 880,470 L880,505 Q660,470 470,505 Z"/><rect x="520" y="535" width="310" height="22"/>
   </g>
   <g opacity=".35" transform="translate(0,1560) scale(1,-1)" fill="#050816"><rect x="520" y="470" width="30" height="330"/><rect x="800" y="470" width="30" height="330"/><path d="M470,470 Q660,430 880,470 L880,505 Q660,470 470,505 Z"/></g>`)

// 3 ── Sakura Night (dark)
seed = 37
const branch = (x1, y1, x2, y2, depth = 0) => {
  let s = `<path d="M${f(x1)},${f(y1)} Q${f((x1 + x2) / 2 + R(-40, 40))},${f((y1 + y2) / 2 + R(-30, 30))} ${f(x2)},${f(y2)}" stroke="#2a1021" stroke-width="${f(Math.max(2, 16 - depth * 4))}" fill="none" stroke-linecap="round"/>`
  const bl = (x, y) => Array.from({ length: 9 }, () => `<circle cx="${f(x + R(-60, 60))}" cy="${f(y + R(-45, 45))}" r="${f(R(10, 26))}" fill="${rnd() < .5 ? '#ffb7d0' : '#ff8fb8'}" opacity="${f(R(.65, .95))}"/>`).join('')
  s += bl(x2, y2)
  if (depth < 3) for (let k = 0; k < 2; k++) s += branch(x2, y2, x2 + R(-200, 140), y2 + R(-150, 70), depth + 1)
  return s
}
scenes['sakura-night'] = svg(
  grad('sky', [[0, '#0a0b2a'], [0.6, '#241a52'], [1, '#6a2e73']]) + glow('moon', '#ffd9ec', 1) + blur('b', 3),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(180, 500)}
   <circle cx="420" cy="260" r="260" fill="url(#moon)" opacity=".55"/><circle cx="420" cy="260" r="80" fill="#fff0f7"/>
   ${ridge(760, 60, '#1b1240', 8)}${ridge(860, 40, '#120b2e', 10)}
   <g filter="url(#b)" opacity=".9">${branch(1980, 120, 1450, 330)}${branch(1980, 420, 1500, 520)}</g>
   ${branch(1980, 150, 1350, 300)}${branch(1960, 480, 1400, 560)}
   ${petals(90, '#ffc0d8', 1080)}`)

// 4 ── Neon Skyline (dark)
seed = 51
scenes['neon-skyline'] = svg(
  grad('sky', [[0, '#07031a'], [0.5, '#2a0f5c'], [1, '#c2297a']]) + glow('g1', '#ff3fa4', .9) + glow('g2', '#35d3ff', .8) + blur('b', 40),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(110, 360)}
   <circle cx="520" cy="640" r="520" fill="url(#g1)" opacity=".55"/><circle cx="1500" cy="560" r="480" fill="url(#g2)" opacity=".5"/>
   ${cloud(900, 380, 1100, 90, '#7a2fa8', '#3d1470', .55)}
   ${city(880, '#150a33', '#7ae8ff', .2, 160, 520)}${city(980, '#0a0520', '#ff7ac8', .24, 120, 360)}${city(1080, '#050212', '#ffe27a', .26, 80, 220)}
   <rect x="0" y="960" width="${W}" height="120" fill="#06010f" opacity=".6"/>`)

// 5 ── Summer Clouds (light)
seed = 61
scenes['summer-clouds'] = svg(
  grad('sky', [[0, '#3f8de8'], [0.55, '#7cc2ff'], [1, '#d8f1ff']]) + glow('sun', '#fff6cc', 1),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>
   <circle cx="1560" cy="180" r="420" fill="url(#sun)" opacity=".8"/>
   ${cloud(380, 330, 760, 230, '#ffffff', '#cfe6fb')}${cloud(1250, 270, 900, 260, '#ffffff', '#c6e0fa')}${cloud(1650, 620, 740, 210, '#ffffff', '#cde4fa')}${cloud(620, 740, 980, 240, '#ffffff', '#c9e2fa')}${cloud(1000, 940, 1500, 220, '#f6fbff', '#bcd9f6')}
   ${birds(5, '#3b5d8f')}`)

// 6 ── Starlit Rail (dark)
seed = 73
scenes['starlit-rail'] = svg(
  grad('sky', [[0, '#050b24'], [0.5, '#1a2f6e'], [0.85, '#4b6fc2'], [1, '#9bb8e8']]) + glow('g', '#ffe9a8', .9) + blur('b', 6),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(420, 700)}
   <path d="M0,520 Q900,${380} 1920,560 L1920,680 Q900,520 0,660 Z" fill="#fff" opacity=".05" filter="url(#b)"/>
   ${ridge(760, 70, '#0b1740', 9)}${ridge(820, 45, '#060d2b', 10)}
   <rect y="840" width="${W}" height="240" fill="#050a1e"/>
   <path d="M-100,1080 L960,830 L2020,1080" stroke="#2b3f78" stroke-width="10" fill="none"/>
   <path d="M300,1080 L960,830 L1620,1080" stroke="#3c548f" stroke-width="6" fill="none" opacity=".8"/>
   ${Array.from({ length: 9 }, (_, i) => { const t = (i + 1) / 10, y = 830 + (1080 - 830) * t * t, w = 40 + 700 * t * t, x = 960 - w / 2; return `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(4 + 8 * t)}" fill="#1a2a56"/>` }).join('')}
   <g fill="#030612"><rect x="215" y="420" width="12" height="420"/><rect x="1690" y="450" width="12" height="400"/><rect x="170" y="430" width="100" height="8"/></g>
   <circle cx="221" cy="440" r="200" fill="url(#g)" opacity=".35"/><circle cx="221" cy="438" r="9" fill="#fff4c9"/>`)

// 7 ── Lantern Festival (dark)
seed = 89
const lantern = (x, y, s) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(s * 2.8)}" fill="url(#lg)" opacity=".8"/><rect x="${f(x - s)}" y="${f(y - s * 1.3)}" width="${f(s * 2)}" height="${f(s * 2.6)}" rx="${f(s * .5)}" fill="#ffb347"/><rect x="${f(x - s * .7)}" y="${f(y - s * .9)}" width="${f(s * 1.4)}" height="${f(s * 1.8)}" rx="${f(s * .35)}" fill="#ffe59a" opacity=".9"/>`
scenes['lantern-festival'] = svg(
  grad('sky', [[0, '#090618'], [0.5, '#251243'], [1, '#6a2a58']]) + glow('lg', '#ffb347', .9),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(200, 600)}
   ${ridge(820, 60, '#150a2a', 9)}${ridge(900, 40, '#0b0518', 10)}
   ${Array.from({ length: 46 }, () => { const y = R(80, 960); return lantern(R(40, W - 40), y, R(7, 24) * (0.5 + y / 1400)) }).join('')}`)

// 8 ── Blossom Dawn (light)
seed = 97
scenes['blossom-dawn'] = svg(
  grad('sky', [[0, '#ffd1e3'], [0.45, '#ffe6d0'], [1, '#fff6e4']]) + glow('sun', '#fff2c2', 1),
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>
   <circle cx="960" cy="640" r="480" fill="url(#sun)" opacity=".9"/><circle cx="960" cy="640" r="130" fill="#fffbe6"/>
   ${cloud(420, 300, 700, 90, '#ffffff', '#ffd9e8', .9)}${cloud(1500, 240, 800, 90, '#ffffff', '#ffd6e6', .9)}
   ${ridge(700, 70, '#f3b6cf', 8, .9)}${ridge(780, 60, '#e79bc0', 9, .95)}${ridge(880, 45, '#cf7eab', 10)}${ridge(970, 30, '#b2628f', 12)}
   ${petals(120, '#ff9ec3', 1000)}${birds(4, '#8a4a6f')}`)

const meta = []
for (const [name, body] of Object.entries(scenes)) {
  writeFileSync(`public/wallpapers/anime-${name}.svg`, body)
  meta.push(name)
}
console.log('wrote', meta.join(', '))
