import { bookmarksModule } from '@/modules/bookmarks'
import type { BookmarkItem } from '@/modules/bookmarks'

export class BookmarkSearch {
  private readonly overlay: HTMLElement
  private readonly input: HTMLInputElement
  private readonly results: HTMLElement

  constructor() {
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay bookmark-search-overlay'
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-label', 'Search bookmarks')

    this.overlay.innerHTML = `
      <div class="bookmark-search-panel">
        <div class="bookmark-search-header">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input class="bookmark-search-input" type="text"
                 placeholder="Search bookmarks…" autocomplete="off"
                 aria-label="Search bookmarks" spellcheck="false" />
          <kbd class="bookmark-search-esc">esc</kbd>
        </div>
        <div class="bookmark-search-results" role="listbox" aria-label="Results"></div>
        <div class="bookmark-search-footer">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>esc close</span>
        </div>
      </div>
    `

    this.input   = this.overlay.querySelector('.bookmark-search-input')!
    this.results = this.overlay.querySelector('.bookmark-search-results')!

    this.input.addEventListener('input', () => this.query(this.input.value))
    this.overlay.addEventListener('click', (e) => { if (e.target === this.overlay) this.close() })

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close()
      if (e.key === 'ArrowDown') this.navigate(1)
      if (e.key === 'ArrowUp')   this.navigate(-1)
      if (e.key === 'Enter')     this.openSelected()
    })
  }

  open(): void {
    document.body.appendChild(this.overlay)
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
    this.input.value = ''
    this.query('')
    requestAnimationFrame(() => this.input.focus())
  }

  close(): void {
    this.overlay.classList.remove('modal-overlay--visible')
    this.overlay.addEventListener('transitionend', () => this.overlay.remove(), { once: true })
  }

  private query(q: string): void {
    const items = q.trim()
      ? bookmarksModule.search(q)
      : [...bookmarksModule.getPinned(), ...bookmarksModule.getTopSites()].slice(0, 12)

    this.results.innerHTML = items.length
      ? items.map((b, i) => this.resultRow(b, i)).join('')
      : `<div class="bookmark-search-empty">Nothing found — try a different search.</div>`

    this.results.querySelectorAll<HTMLAnchorElement>('.bookmark-result').forEach(row => {
      row.addEventListener('mouseenter', () => this.setActive(row))
    })
  }

  private resultRow(b: BookmarkItem, i: number): string {
    const domain = (() => { try { return new URL(b.url).hostname } catch { return b.url } })()
    return `
      <a class="bookmark-result ${i === 0 ? 'bookmark-result--active' : ''}"
         href="${b.url}" target="_blank" rel="noopener noreferrer"
         role="option" aria-selected="${i === 0}"
         data-url="${b.url}">
        <img class="bookmark-result__icon" src="${b.favicon}" alt="" aria-hidden="true"
             onerror="this.style.display='none'" />
        <div class="bookmark-result__text">
          <span class="bookmark-result__title">${b.title}</span>
          <span class="bookmark-result__url">${domain}</span>
        </div>
        ${b.isPinned ? '<span class="bookmark-result__pin" aria-label="Pinned">📌</span>' : ''}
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
