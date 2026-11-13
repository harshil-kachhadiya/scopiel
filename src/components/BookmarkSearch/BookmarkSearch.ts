import { isAvailable, accessPromptHtml, wireAccessPrompt } from '@/modules/browserAccess'
import { Bookmark, CornerDownLeft, Pin, Search } from 'lucide'
import { bookmarksModule } from '@/modules/bookmarks'
import type { BookmarkItem } from '@/modules/bookmarks'
import { icon } from '@/utils/icons'
import { escapeHtml, hostOf, faviconImg, hydrateFavicons } from '@/utils/domHelpers'

export class BookmarkSearch {
  private readonly overlay: HTMLElement
  private readonly input: HTMLInputElement
  private readonly results: HTMLElement
  private isOpen = false

  constructor() {
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay bookmark-search-overlay'

    this.overlay.innerHTML = `
      <div class="bookmark-search-panel" role="dialog" aria-modal="true" aria-label="Search bookmarks">
        <div class="bookmark-search-header">
          ${icon(Search, 20)}
          <input class="bookmark-search-input" type="text"
                 placeholder="Search bookmarks and top sites…" autocomplete="off"
                 aria-label="Search bookmarks" spellcheck="false" />
          <kbd class="bookmark-search-esc">esc</kbd>
        </div>
        <div class="bookmark-search-results" role="listbox" aria-label="Results"></div>
        <div class="bookmark-search-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> open</span>
          <span><kbd>esc</kbd> close</span>
        </div>
      </div>
    `

    this.input   = this.overlay.querySelector('.bookmark-search-input')!
    this.results = this.overlay.querySelector('.bookmark-search-results')!

    this.input.addEventListener('input', () => this.query(this.input.value))
    this.overlay.addEventListener('mousedown', (e) => { if (e.target === this.overlay) this.close() })

    document.addEventListener('keydown', (e) => {
      if (!this.isOpen) return
      if (e.key === 'Escape')    { e.preventDefault(); this.close() }
      if (e.key === 'ArrowDown') { e.preventDefault(); this.navigate(1) }
      if (e.key === 'ArrowUp')   { e.preventDefault(); this.navigate(-1) }
      if (e.key === 'Enter')     { e.preventDefault(); this.openSelected() }
    })
  }

  open(): void {
    if (this.isOpen) return
    this.isOpen = true
    document.body.appendChild(this.overlay)
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
    this.input.value = ''
    this.query('')
    requestAnimationFrame(() => this.input.focus())
  }

  close(): void {
    if (!this.isOpen) return
    this.isOpen = false
    this.overlay.classList.remove('modal-overlay--visible')
    setTimeout(() => { if (!this.isOpen) this.overlay.remove() }, 260)
  }

  private query(q: string): void {
    const items = q.trim()
      ? bookmarksModule.search(q)
      : [...bookmarksModule.getPinned(), ...bookmarksModule.getTopSites()].slice(0, 12)

    if (!isAvailable('bookmarks')) { this.results.innerHTML = accessPromptHtml('bookmarks'); wireAccessPrompt(this.results); return }
    this.results.innerHTML = items.length
      ? items.map((b, i) => this.resultRow(b, i)).join('')
      : `<div class="bookmark-search-empty">
           ${icon(Bookmark, 28)}
           <p>${q.trim() ? 'No bookmarks match your search.' : 'No bookmarks or top sites yet.'}</p>
           <span>${q.trim() ? 'Try a different keyword.' : 'Sites you visit often will appear here.'}</span>
         </div>`
    hydrateFavicons(this.results)

    this.results.querySelectorAll<HTMLAnchorElement>('.bookmark-result').forEach(row => {
      row.addEventListener('mouseenter', () => this.setActive(row))
    })
  }

  private resultRow(b: BookmarkItem, i: number): string {
    const domain = hostOf(b.url) || b.url
    return `
      <a class="bookmark-result ${i === 0 ? 'bookmark-result--active' : ''}"
         href="${escapeHtml(b.url)}" rel="noopener noreferrer"
         role="option" aria-selected="${i === 0}"
         data-url="${escapeHtml(b.url)}">
        ${b.favicon
          ? `<img class="fav bookmark-result__icon" src="${escapeHtml(b.favicon)}" alt="" aria-hidden="true" draggable="false"
                  data-fav-letter="${escapeHtml(b.title.charAt(0).toUpperCase() || '?')}" />`
          : faviconImg(b.url, b.title, 'bookmark-result__icon', 64)}
        <div class="bookmark-result__text">
          <span class="bookmark-result__title">${escapeHtml(b.title)}</span>
          <span class="bookmark-result__url">${escapeHtml(domain)}</span>
        </div>
        ${b.isPinned ? `<span class="bookmark-result__pin" aria-label="Pinned">${icon(Pin, 14)}</span>` : ''}
        <span class="bookmark-result__enter" aria-hidden="true">${icon(CornerDownLeft, 14)}</span>
      </a>
    `
  }

  private setActive(row: HTMLElement): void {
    this.results.querySelectorAll('.bookmark-result--active').forEach(r => {
      r.classList.remove('bookmark-result--active')
      r.setAttribute('aria-selected', 'false')
    })
    row.classList.add('bookmark-result--active')
    row.setAttribute('aria-selected', 'true')
  }

  private navigate(dir: 1 | -1): void {
    const rows  = [...this.results.querySelectorAll<HTMLElement>('.bookmark-result')]
    const idx   = rows.findIndex(r => r.classList.contains('bookmark-result--active'))
    const next  = Math.max(0, Math.min(rows.length - 1, idx + dir))
    if (rows[next]) { this.setActive(rows[next]); rows[next].scrollIntoView({ block: 'nearest' }) }
  }

  private openSelected(): void {
    const active = this.results.querySelector<HTMLAnchorElement>('.bookmark-result--active')
    if (active) { active.click(); this.close() }
  }
}
