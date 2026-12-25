import { historyModule } from '@/modules/history'
import { userPrefs } from '@/modules/userPrefs'
import { isAvailable, accessPromptHtml, wireAccessPrompt } from '@/modules/browserAccess'
import { escapeHtml, faviconImg, hydrateFavicons, hostOf } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'
import { Flame, Clock } from 'lucide'

/**
 * Launchpad — a Mac-style box of app icons in the centre of the page.
 * It opens ONLY when Ctrl is held AND the pointer is over the shortcuts area (or the bookmark
 * button). Pressing Ctrl alone, or hovering alone, does nothing. It shows your 10 most visited
 * and 10 most recently visited sites, and closes when either condition stops being true.
 */

interface Item { title: string; url: string }

const TRIGGERS = '.quick-links, #bookmarks-btn'
const LIMIT = 10
const CLOSE_DELAY = 220

function label(title: string, url: string): string {
  const host = hostOf(url)
  const t = (title || '').trim()
  if (!t || t === url) return host || url
  return t.length > 22 ? t.slice(0, 21) + '…' : t
}

export class Launchpad {
  private readonly el: HTMLElement
  private shown = false
  private opening = false
  private ctrl = false
  private closeTimer: ReturnType<typeof setTimeout> | null = null
  private top: Item[] = []
  private recent: Item[] = []

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'lpad'
    this.el.setAttribute('role', 'dialog')
    this.el.setAttribute('aria-label', 'Most visited and recently visited sites')
    this.el.hidden = true
    document.body.appendChild(this.el)

    // Track Ctrl and the pointer together: the launchpad needs both, never just one.
    document.addEventListener('pointermove', (e) => { this.ctrl = e.ctrlKey || e.metaKey; this.sync(e.target as Element | null) }, { passive: true })
    document.addEventListener('keydown', (e) => { if (e.key === 'Control' || e.key === 'Meta') { this.ctrl = true; this.sync(this.hovered()) } })
    document.addEventListener('keyup',   (e) => { if (e.key === 'Control' || e.key === 'Meta') { this.ctrl = false; this.sync(this.hovered()) } })
    window.addEventListener('blur', () => { this.ctrl = false; this.hide(true) })
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.ctrl = false; this.hide(true) } })
  }

  /** The element currently under the pointer (works even when the pointer is still). */
  private hovered(): Element | null {
    const hov = document.querySelectorAll(':hover')
    return hov.length ? hov[hov.length - 1] : null
  }

  private overTrigger(el: Element | null): boolean {
    return !!el?.closest?.(`${TRIGGERS}, .lpad`)
  }

  private blocked(): boolean {
    const a = document.activeElement as HTMLElement | null
    if (a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.id !== 'search-input'))) return true
    return !!document.querySelector('.modal-overlay, .note-card-overlay, .wpx-preview, .drawer--open, .history-panel--open, .erad.is-open, .search-engine-dropdown')
  }

  private sync(target: Element | null): void {
    const want = userPrefs.get().ctrlLaunchpad && this.ctrl && this.overTrigger(target) && !this.blocked()
    if (want) {
      if (this.closeTimer) { clearTimeout(this.closeTimer); this.closeTimer = null }
      void this.show()
    } else if (this.shown || this.opening) {
      this.scheduleHide()
    }
  }

  private scheduleHide(): void {
    if (this.closeTimer) return
    this.closeTimer = setTimeout(() => {
      this.closeTimer = null
      // Re-check: the pointer may have come back onto the box meanwhile.
      if (this.ctrl && this.overTrigger(this.hovered())) return
      this.hide(false)
    }, CLOSE_DELAY)
  }

  private async load(): Promise<void> {
    try {
      const data = await historyModule.analyze()
      this.top    = data.topSites.slice(0, LIMIT).map(s => ({ title: s.title, url: s.url }))
      this.recent = data.recentSites.slice(0, LIMIT).map(s => ({ title: s.title, url: s.url }))
    } catch { this.top = []; this.recent = [] }
  }

  private section(title: string, node: typeof Flame, items: Item[]): string {
    if (!items.length) return ''
    return `
      <section class="lpad__sec">
        <h4 class="lpad__title">${icon(node, 13)}<span>${title}</span><b>${items.length}</b></h4>
        <div class="lpad__grid">
          ${items.map(i => `
            <a class="lpad__app" href="${escapeHtml(i.url)}" rel="noopener noreferrer" aria-label="${escapeHtml(label(i.title, i.url))}">
              <span class="lpad__icon">${faviconImg(i.url, i.title, 'lpad__fav', 64, true)}</span>
              <span class="lpad__name">${escapeHtml(label(i.title, i.url))}</span>
            </a>`).join('')}
        </div>
      </section>`
  }

  private render(): void {
    if (!isAvailable('history')) { this.el.innerHTML = `<div class="lpad__empty">${accessPromptHtml('history')}</div>`; wireAccessPrompt(this.el); return }
    const html = this.section('Most visited', Flame, this.top) + this.section('Recently visited', Clock, this.recent)
    this.el.innerHTML = html || `<div class="lpad__empty">${icon(Clock, 24)}<p>Your most visited and recent sites will show up here.</p></div>`
    hydrateFavicons(this.el)
  }

  private async show(): Promise<void> {
    if (this.shown || this.opening) return
    this.opening = true
    await this.load()
    this.opening = false
    // Conditions may have changed while loading.
    if (!(this.ctrl && this.overTrigger(this.hovered())) || this.blocked()) return
    this.shown = true
    this.render()
    this.el.hidden = false
    void this.el.offsetWidth
    this.el.classList.add('is-on')
    document.body.classList.add('lpad-on')
  }

  private hide(immediate: boolean): void {
    if (this.closeTimer) { clearTimeout(this.closeTimer); this.closeTimer = null }
    this.opening = false
    if (!this.shown) return
    this.shown = false
    this.el.classList.remove('is-on')
    document.body.classList.remove('lpad-on')
    if (immediate) this.el.hidden = true
    else setTimeout(() => { if (!this.shown) this.el.hidden = true }, 220)
  }
}
