import type { IconNode } from 'lucide'
import { icon } from './icons'
import { escapeHtml } from './domHelpers'

export interface MenuItem {
  label:   string
  ico?:    IconNode
  danger?: boolean
  checked?: boolean        // shown with a tick; leave out for ordinary items
  run:     () => void
}

let closeOpen: (() => void) | null = null

/** A small menu at a point on the screen. A string in the list is a heading, null a line between items. */
export function openMenu(x: number, y: number, items: Array<MenuItem | string | null>): void {
  closeOpen?.()
  const before = document.activeElement as HTMLElement | null
  const menu = document.createElement('div')
  menu.className = 'ql-ctx card ctx-menu'
  menu.setAttribute('role', 'menu')
  menu.innerHTML = items.map((it, n) => {
    if (it === null) return '<div class="ctx-menu__sep"></div>'
    if (typeof it === 'string') return `<div class="ctx-menu__title">${escapeHtml(it)}</div>`
    const role = it.checked === undefined ? 'role="menuitem"' : `role="menuitemradio" aria-checked="${it.checked}"`
    return `<button type="button" class="ql-ctx-item${it.danger ? ' ql-ctx-item--danger' : ''}" ${role} data-n="${n}">${it.ico ? icon(it.ico, 16) : ''}<span>${escapeHtml(it.label)}</span></button>`
  }).join('')
  menu.style.cssText = 'position:fixed;z-index:900;max-height:calc(100vh - 16px);overflow-y:auto;'
  document.body.append(menu)
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8))}px`
  menu.style.top  = `${Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8))}px`

  const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button')]
  const listening = new AbortController(), { signal } = listening
  const close = (): void => { menu.remove(); listening.abort(); closeOpen = null }
  closeOpen = close
  menu.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-n]')
    if (!b) return
    close()
    ;(items[Number(b.dataset.n)] as MenuItem).run()
  })
  document.addEventListener('mousedown', e => { if (!menu.contains(e.target as Node)) close() }, { signal, capture: true })
  document.addEventListener('keydown', e => {
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape' || e.key === 'Tab') { close(); before?.focus({ preventScroll: true }) }
    else if (e.key === 'ArrowDown') buttons[(at + 1) % buttons.length].focus()
    else if (e.key === 'ArrowUp') buttons[(at - 1 + buttons.length) % buttons.length].focus()
    else return
    e.preventDefault(); e.stopPropagation()
  }, { signal, capture: true })
  window.addEventListener('resize', close, { signal })
  buttons[0]?.focus({ preventScroll: true })
}
