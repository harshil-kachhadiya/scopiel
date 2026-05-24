import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync, mkdirSync } from 'fs'

const svg = readFileSync('public/icons/icon.svg', 'utf8')
mkdirSync('public/icons', { recursive: true })

for (const size of [16, 48, 128]) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: size },
    font: { loadSystemFonts: false },
  })
  const png = resvg.render().asPng()
  writeFileSync(`public/icons/icon${size}.png`, png)
  console.log(`✓ public/icons/icon${size}.png  (${size}×${size})`)
}

console.log('\nIcons ready.')
