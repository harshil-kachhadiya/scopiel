/**
 * Small DOM helpers shared by the new-tab components.
 * (CSP forbids inline handlers, so favicon fallbacks are wired from JS.)
 */

import { icon } from './icons'
import { Globe } from 'lucide'

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

/** Hosts that can never have a public favicon (localhost, LAN/IP, intranet names). */
function isPrivateHost(host: string): boolean {
  return (
    !host.includes('.') ||
    host.endsWith('.local') || host.endsWith('.lan') || host.endsWith('.internal') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')
  )
}

/**
 * Favicon URLs to try, in order. Returns [] when none can exist.
 * 1) Google faviconV2 for the site's own address. It looks the icon up per host, so mail.google.com
 *    gets Gmail's icon and calendar.google.com gets Calendar's. It answers 404 when a site has no icon.
 * 2) The older Google s2 service, which only knows the main domain (it shows the plain Google "G" for
 *    every google.com subdomain), so it is only the backup.
 * A response smaller than 24px for a large slot is treated as "no logo" (see hydrateFavicons).
 */
function faviconSources(urlOrHost: string, size: number): string[] {
  const isUrl = urlOrHost.includes('/') || urlOrHost.includes(':')
  const host = isUrl ? hostOf(urlOrHost) : urlOrHost
  if (!host || isPrivateHost(host)) return []
  return [
    ...(isUrl ? [chromeFaviconUrl(urlOrHost, size)] : []).filter(Boolean),
    `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent('https://' + host)}&size=${size}`,
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=${size}`,
  ]
}

/**
 * Chrome's own icon for this exact page: the one its tab strip shows (Sheets, Maps, Docs... each their own),
 * even when several pages share one address. Needs the "favicon" permission. For a page Chrome has never
 * seen it answers with a generic globe, which `isChromeDefault` spots so the web lookups can take over.
 */
function chromeFaviconUrl(pageUrl: string, size: number): string {
  try {
    if (typeof chrome === 'undefined' || !chrome.runtime?.getURL || !/^https?:/.test(pageUrl)) return ''
    return `${chrome.runtime.getURL('/_favicon/')}?pageUrl=${encodeURIComponent(pageUrl)}&size=${size}`
  } catch { return '' }
}

const readPixels = (img: HTMLImageElement): Uint8ClampedArray => {
  const c = document.createElement('canvas'); c.width = c.height = 16
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, 16, 16)
  return ctx.getImageData(0, 0, 16, 16).data
}
let chromeDefault: Promise<Uint8ClampedArray | null> | null = null
function defaultPixels(): Promise<Uint8ClampedArray | null> {
  chromeDefault ??= new Promise(resolve => {
    const url = chromeFaviconUrl('https://scopiel-no-such-page.invalid/', 64)
    if (!url) { resolve(null); return }
    const img = new Image()
    img.onload = () => { try { resolve(readPixels(img)) } catch { resolve(null) } }
    img.onerror = () => resolve(null)
    img.src = url
  })
  return chromeDefault
}
/** True when Chrome answered with its generic globe (it has no icon for that page). */
async function isChromeDefault(img: HTMLImageElement): Promise<boolean> {
  try {
    const [def, mine] = [await defaultPixels(), readPixels(img)]
    if (!def) return false
    let diff = 0
    for (let i = 0; i < def.length; i++) diff += Math.abs(def[i] - mine[i])
    return diff / def.length < 3
  } catch { return false }
}

/**
 * A logo in just white or just black cannot be seen on a tile of that colour (ChatGPT, GitHub, X...). Marks such logos,
 * so CSS can turn them around where needed (polish.css). Pictures from other servers cannot be read: they stay as they are.
 */
function markTone(img: HTMLImageElement): void {
  let light = false, dark = false
  try {
    const px = readPixels(img)
    let solid = 0, white = 0, black = 0
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 110) continue
      solid++
      if (Math.min(px[i], px[i + 1], px[i + 2]) > 205) white++
      if (Math.max(px[i], px[i + 1], px[i + 2]) < 65) black++
    }
    const seeThrough = solid > 0 && solid < 256 * .82               // otherwise it has a background of its own
    light = seeThrough && white > solid * .92
    dark  = seeThrough && black > solid * .92
  } catch { /* not readable */ }
  img.classList.toggle('fav--light', light)
  img.classList.toggle('fav--dark', dark)
}

/** Default icon for sites without a logo: a globe on a soft accent gradient tile. */
function defaultTile(cls: string): string {
  return `<span class="fav-fallback fav-fallback--default ${cls}" aria-hidden="true">${icon(Globe, 18, { stroke: 1.9 })}</span>`
}

/**
 * Markup for a favicon with a default-icon fallback.
 * Call `hydrateFavicons(root)` after inserting it into the DOM.
 * `own`: only Chrome's own icon, never a web lookup. For history and bookmarks, whose addresses must not leave the computer.
 */
export function faviconImg(urlOrHost: string, label: string, cls = '', size = 64, own = false): string {
  const [src, ...alts] = own ? [chromeFaviconUrl(urlOrHost, size)] : faviconSources(urlOrHost, size)
  void label
  if (!src) return defaultTile(cls)
  return `<img class="fav ${cls}" src="${escapeHtml(src)}" alt="" aria-hidden="true" loading="lazy" draggable="false" data-fav="1" data-fav-size="${size}"${alts.length ? ` data-fav-alts="${escapeHtml(JSON.stringify(alts))}"` : ''} />`
}

/** Swap missing favicon images for the default icon tile (trying the backup source first). */
export function hydrateFavicons(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>('img[data-fav]').forEach((img) => {
    if (img.dataset.favHooked) return
    img.dataset.favHooked = '1'

    const fallback = () => {
      const tpl = document.createElement('template')
      tpl.innerHTML = defaultTile(img.className.replace(/\bfav\b/, '').trim())
      img.replaceWith(tpl.content.firstElementChild!)
    }
    // Try each backup source in turn, then give up and show the default tile.
    const next = () => {
      let alts: string[] = []
      try { alts = JSON.parse(img.dataset.favAlts ?? '[]') } catch { /* none */ }
      const alt = alts.shift()
      if (alt) { img.dataset.favAlts = JSON.stringify(alts); img.src = alt }
      else fallback()
    }
    const fromChrome = () => img.src.includes('/_favicon/')
    const check = () => { if (fromChrome()) void isChromeDefault(img).then(d => { if (d) next(); else markTone(img) }); else if (isPlaceholder()) next(); else markTone(img) }
    // A tiny image (<24px) in a large slot is a generic placeholder globe, not a real logo.
    const isPlaceholder = () => Number(img.dataset.favSize ?? 0) >= 48 && img.naturalWidth > 0 && img.naturalWidth < 24

    img.addEventListener('error', next)
    img.addEventListener('load', check)
    if (img.complete) {
      if (img.naturalWidth === 0 && img.src) next()
      else check()
    }
  })
}
