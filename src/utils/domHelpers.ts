/**
 * Small DOM helpers shared by the new-tab components.
 * (CSP forbids inline handlers, so favicon fallbacks are wired from JS.)
 */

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

export function faviconUrl(urlOrHost: string, size = 64): string {
  const host = urlOrHost.includes('/') || urlOrHost.includes(':') ? hostOf(urlOrHost) : urlOrHost
  return host ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=${size}` : ''
}

/**
 * Markup for a favicon with a letter-tile fallback.
 * Call `hydrateFavicons(root)` after inserting it into the DOM.
 */
export function faviconImg(urlOrHost: string, label: string, cls = '', size = 64): string {
  const src = faviconUrl(urlOrHost, size)
  const letter = escapeHtml((label.trim().charAt(0) || '?').toUpperCase())
  if (!src) return `<span class="fav-fallback ${cls}" aria-hidden="true">${letter}</span>`
  return `<img class="fav ${cls}" src="${escapeHtml(src)}" alt="" aria-hidden="true" loading="lazy" draggable="false" data-fav-letter="${letter}" />`
}

/** Swap broken favicon images for a letter tile. */
export function hydrateFavicons(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>('img[data-fav-letter]').forEach((img) => {
    const fallback = () => {
      const span = document.createElement('span')
      span.className = img.className.replace(/\bfav\b/, 'fav-fallback')
      if (!span.classList.contains('fav-fallback')) span.classList.add('fav-fallback')
      span.setAttribute('aria-hidden', 'true')
      span.textContent = img.dataset.favLetter ?? '?'
      img.replaceWith(span)
    }
    if (img.complete && img.naturalWidth === 0 && img.src) fallback()
    else img.addEventListener('error', fallback, { once: true })
  })
}
