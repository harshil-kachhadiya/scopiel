/**
 * One rule for opening sites from the new tab: a normal (left) click opens in THIS tab,
 * a middle click opens a background tab. Only web addresses are opened.
 */
export function openUrl(url: string, newTab = false): void {
  try { if (!/^https?:$/.test(new URL(url).protocol)) return } catch { return }
  if (!newTab) { window.location.href = url; return }
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) chrome.tabs.create({ url, active: false })
  else window.open(url, '_blank', 'noopener,noreferrer')
}

/** Wires a middle-click (and stops the browser's auto-scroll circle) on an element that is not a plain link. */
export function onMiddleClick(el: HTMLElement, handler: () => void): void {
  el.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault() })
  el.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); handler() } })
}
