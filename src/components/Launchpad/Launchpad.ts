import { historyModule } from '@/modules/history'
import { storageManager } from '@/utils/StorageManager'
import { escapeHtml, faviconImg, hydrateFavicons, hostOf } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'
import { Flame, Clock, LayoutGrid } from 'lucide'

/**
 * Launchpad — while Ctrl is held, the area under the search bar turns into a Mac-style
 * grid of app icons: your shortcuts, most visited and recently visited sites.
 * Release Ctrl and it fades away. Ctrl + click opens a site in a new tab (plain click too).
 */

interface Item { title: string; url: string }
interface Section { key: string; title: string; node: typeof Flame; items: Item[] }

const KEY_LINKS = 'scopiel_quick_links'
const MAX_PER_SECTION = 12

function shortcuts(): Item[] {
  const links = storageManager.get<Array<{ title: string; url: string }>>(KEY_LINKS) ?? []
  return links.map(l => ({ title: l.title, url: l.url }))
}

function clean(title: string, url: string): string {
  const host = hostOf(url)
  const t = (title || '').trim()
  if (!t || t === url) return host || url
  return t.length > 22 ? t.slice(0, 21) + '…' : t
}

export class Launchpad {
  private readonly el: HTMLElement
  private shown = false
  private loaded = false
  private sections: Section[] = []
  private hideTimer: ReturnType<typeof setTimeout> | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'lpad'
    this.el.setAttribute('role', 'region')
    this.el.setAttribute('aria-label', 'Apps and recent sites')
    this.el.hidden = true
    document.body.appendChild(this.el)

    document.addEventListener('keydown', (e) => { if (e.key === 'Control' && !e.repeat) this.show() })
    document.addEventListener('keyup',   (e) => { if (e.key === 'Control') this.hide() })
    window.addEventListener('blur', () => this.hide())       // never get stuck open
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.hide() })
  }

  private async load(): Promise<void> {
    const mine = shortcuts()
    let top: Item[] = [], recent: Item[] = []
    try {
      const data = await historyModule.analyze()
      top    = data.topSites.map(s => ({ title: s.title, url: s.url }))
      recent = data.recentSites.map(s => ({ title: s.title, url: s.url }))
    } catch { /* history unavailable (e.g. preview) */ }

    const seen = new Set<string>()
    const uniq = (list: Item[]) => list.filter(i => {
      const k = hostOf(i.url) || i.url
      if (seen.has(k)) return false
      seen.add(k); return true
    }).slice(0, MAX_PER_SECTION)

    this.sections = [
      { key: 'apps',   title: 'Your shortcuts',   node: LayoutGrid, items: uniq(mine) },
      { key: 'top',    title: 'Most visited',     node: Flame,      items: uniq(top) },
      { key: 'recent', title: 'Recently visited', node: Clock,      items: uniq(recent) },
    ].filter(s => s.items.length)
    this.loaded = true
  }

  private render(): void {
    if (!this.sections.length) {
      this.el.innerHTML = `<div class="lpad__empty">${icon(LayoutGrid, 24)}<p>Your shortcuts and most visited sites will show up here.</p></div>`
      return
    }
    this.el.innerHTML = this.sections.map(s => `
      <section class="lpad__sec">
        <h4 class="lpad__title">${icon(s.node, 13)}<span>${s.title}</span></h4>
        <div class="lpad__grid">
          ${s.items.map(i => `
            <a class="lpad__app" href="${escapeHtml(i.url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(clean(i.title, i.url))}">
              <span class="lpad__icon">${faviconImg(i.url, i.title, 'lpad__fav', 64)}</span>
              <span class="lpad__name">${escapeHtml(clean(i.title, i.url))}</span>
            </a>`).join('')}
        </div>
      </section>`).join('')
    hydrateFavicons(this.el)
  }

  private async show(): Promise<void> {
    if (this.shown) return
    // Typing in a field or an open dialog: Ctrl is a normal modifier there, not a request for the launchpad.
    const a = document.activeElement as HTMLElement | null
    if (a && (a.isContentEditable || (a.tagName === 'INPUT' && a.id !== 'search-input') || a.tagName === 'TEXTAREA')) return
    if (document.querySelector('.modal-overlay, .note-card-overlay, .wpx-preview, .drawer--open, .history-panel--open')) return
    this.shown = true
    if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null }
    if (!this.loaded) await this.load()
    if (!this.shown) return                    // Ctrl was released while loading
    this.render()
    const bar = document.querySelector('.search-bar-wrap')?.getBoundingClientRect()
    if (bar) this.el.style.setProperty('--lpad-top', `${Math.round(bar.bottom + 16)}px`)
    this.el.hidden = false
    document.body.classList.add('lpad-on')
    void this.el.offsetWidth                  // commit the hidden state, then animate in — no frame callback to race with key release
    this.el.classList.add('is-on')
  }

  private hide(): void {
    if (!this.shown) return
    this.shown = false
    this.el.classList.remove('is-on')
    document.body.classList.remove('lpad-on')
    this.hideTimer = setTimeout(() => { this.el.hidden = true }, 200)
    this.loaded = false                         // refresh next time so it stays current
  }
}
