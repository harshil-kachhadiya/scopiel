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
 * Favicon URL, or '' when none can exist.
 * Uses Google's faviconV2 endpoint WITHOUT fallback options: it answers 404 when a site
 * has no icon (the older s2 endpoint returned a generic globe image instead), so the
 * caller can show our own default icon.
 */
export function faviconUrl(urlOrHost: string, size = 64): string {
  const host = urlOrHost.includes('/') || urlOrHost.includes(':') ? hostOf(urlOrHost) : urlOrHost
  if (!host || isPrivateHost(host)) return ''
  return `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&url=${encodeURIComponent('https://' + host)}&size=${size}`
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
  const src = faviconUrl(urlOrHost, size)
  void label
  if (!src) return defaultTile(cls)
  return `<img class="fav ${cls}" src="${escapeHtml(src)}" alt="" aria-hidden="true" loading="lazy" draggable="false" data-fav="1" data-fav-size="${size}" />`
}

/** Swap missing favicon images for the default icon tile. */
export function hydrateFavicons(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>('img[data-fav]').forEach((img) => {
    const fallback = () => {
      const tpl = document.createElement('template')
      tpl.innerHTML = defaultTile(img.className.replace(/\bfav\b/, '').trim())
      img.replaceWith(tpl.content.firstElementChild!)
    }
    // A tiny image (<24px) for a large slot is the generic placeholder globe, not a real logo.
    const isPlaceholder = () => Number(img.dataset.favSize ?? 0) >= 48 && img.naturalWidth > 0 && img.naturalWidth < 24
    if (img.complete) {
      if ((img.naturalWidth === 0 && img.src) || isPlaceholder()) fallback()
    } else {
      img.addEventListener('error', fallback, { once: true })
      img.addEventListener('load', () => { if (isPlaceholder()) fallback() }, { once: true })
    }
  })
}
