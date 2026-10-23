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
 * 1) Google s2 — reliable, returns a real 64px logo for popular sites (and a 16px generic
 *    globe when it has nothing).
 * 2) Google faviconV2 without fallback options — answers 404 when a site has no icon.
 * A response smaller than 24px for a large slot is treated as "no logo" (see hydrateFavicons).
 */
function faviconSources(urlOrHost: string, size: number): string[] {
  const host = urlOrHost.includes('/') || urlOrHost.includes(':') ? hostOf(urlOrHost) : urlOrHost
  if (!host || isPrivateHost(host)) return []
  return [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=${size}`,
    `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&url=${encodeURIComponent('https://' + host)}&size=${size}`,
  ]
}

export function faviconUrl(urlOrHost: string, size = 64): string {
  return faviconSources(urlOrHost, size)[0] ?? ''
}

/** Default icon for sites without a logo: a globe on a soft accent gradient tile. */
function defaultTile(cls: string): string {
  return `<span class="fav-fallback fav-fallback--default ${cls}" aria-hidden="true">${icon(Globe, 18, { stroke: 1.9 })}</span>`
}

/**
 * Markup for a favicon with a default-icon fallback.
 * Call `hydrateFavicons(root)` after inserting it into the DOM.
 */
export function faviconImg(urlOrHost: string, label: string, cls = '', size = 64): string {
  const [src, alt] = faviconSources(urlOrHost, size)
  void label
  if (!src) return defaultTile(cls)
  return `<img class="fav ${cls}" src="${escapeHtml(src)}" alt="" aria-hidden="true" loading="lazy" draggable="false" data-fav="1" data-fav-size="${size}"${alt ? ` data-fav-alt="${escapeHtml(alt)}"` : ''} />`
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
    // Try the backup source once, then give up and show the default tile.
    const next = () => {
      const alt = img.dataset.favAlt
      if (alt) { delete img.dataset.favAlt; img.src = alt }
      else fallback()
    }
    // A tiny image (<24px) in a large slot is a generic placeholder globe, not a real logo.
    const isPlaceholder = () => Number(img.dataset.favSize ?? 0) >= 48 && img.naturalWidth > 0 && img.naturalWidth < 24

    img.addEventListener('error', next)
    img.addEventListener('load', () => { if (isPlaceholder()) next() })
    if (img.complete) {
      if (img.naturalWidth === 0 && img.src) next()
      else if (isPlaceholder()) next()
    }
  })
}
