import { storageManager } from './StorageManager'

/**
 * One-time tips. Each is shown once per browser, right after someone makes their first item of that kind,
 * and only for things the screen does not show by itself (dragging, right-clicking, double-clicking).
 */
const KEY = 'scopiel_tips_seen'
const TIPS = {
  topLink:  'Drag to move it. Right-click to edit or remove it.',
  homeLink: 'Drag it onto another one to make a group. Right-click to edit or remove it.',
  note:     'Drag it into a folder. Right-click to pin it to your home screen.',
  folder:   'Drag notes here to put them in. Double-click the name to change it.',
}

/** Every tip may show once more (Settings → Help). */
export const showTipsAgain = (): void => storageManager.remove(KEY)

let closeOpen: (() => void) | null = null

/** `find` looks the item up each time, because lists are drawn again while the tip is open. */
export function showTipOnce(name: keyof typeof TIPS, find: () => HTMLElement | null | undefined): void {
  const spot = (): DOMRect | null => {
    const el = find(), r = el?.checkVisibility() ? el.getBoundingClientRect() : null
    return r && r.width && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight ? r : null
  }
  const seen = storageManager.get<string[]>(KEY) ?? []
  if (seen.includes(name) || !spot()) return
  storageManager.set(KEY, [...seen, name])
  closeOpen?.()                                                                // never two at a time

  const tip = document.createElement('div')
  tip.className = 'once-tip'
  tip.setAttribute('role', 'status')
  tip.innerHTML = `<p>${TIPS[name]}</p><button class="btn btn--primary" type="button">Got it</button>`
  document.body.append(tip)
  const listening = new AbortController(), { signal } = listening
  const place = (): void => {
    const at = spot()
    if (!at) { close(); return }                                               // removed, or its panel was closed
    const middle = at.left + Math.min(at.width / 2, 160), above = at.bottom + 12 + tip.offsetHeight > window.innerHeight - 8
    const left = Math.max(8, Math.min(middle - tip.offsetWidth / 2, window.innerWidth - tip.offsetWidth - 8))
    tip.classList.toggle('once-tip--above', above)
    tip.style.left = `${left}px`
    tip.style.top = `${above ? at.top - 12 - tip.offsetHeight : at.bottom + 12}px`
    tip.style.setProperty('--arrow', `${middle - left}px`)
  }
  const follow = setInterval(place, 250)
  const close = (): void => { tip.remove(); listening.abort(); clearInterval(follow); closeOpen = null }
  closeOpen = close
  place()
  tip.querySelector('button')!.addEventListener('click', close)
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close() }, { signal, capture: true })
  for (const used of ['contextmenu', 'dragstart', 'dblclick']) document.addEventListener(used, close, { signal, capture: true })      // found out already
  document.addEventListener('scroll', place, { signal, capture: true, passive: true })
  window.addEventListener('resize', place, { signal })
}
