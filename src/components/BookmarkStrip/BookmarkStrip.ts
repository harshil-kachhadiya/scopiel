import { bookmarksModule } from '@/modules/bookmarks'
import { BookmarkSearch } from '@/components/BookmarkSearch/BookmarkSearch'
import type { BookmarkItem } from '@/modules/bookmarks'

export class BookmarkStrip {
  private readonly el: HTMLElement
  private search: BookmarkSearch | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'bookmark-strip'
    this.el.setAttribute('aria-label', 'Quick bookmarks')
    this.render()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  openSearch(): void {
    if (!this.search) this.search = new BookmarkSearch()
    this.search.open()
  }

  private render(): void {
    const pinned   = bookmarksModule.getPinned()
    const topSites = bookmarksModule.getTopSites()
    const shown    = this.dedupe([...pinned, ...topSites]).slice(0, 8)

    this.el.innerHTML = `
      <div class="bookmark-strip__items" role="list">
        ${shown.map(b => this.bookmarkCard(b)).join('')}
        <button class="bookmark-strip__search-btn btn btn--icon"
                aria-label="Search bookmarks (/) ">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
        </button>
      </div>
    `

    this.el.querySelectorAll<HTMLAnchorElement>('.bookmark-card').forEach(card => {
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        const id = card.dataset.id!
        this.showContextMenu(id, e.clientX, e.clientY)
      })
    })

    this.el.querySelector('.bookmark-strip__search-btn')!.addEventListener('click', () => {
      this.openSearch()
    })
  }

  private bookmarkCard(b: BookmarkItem): string {
    const label = b.title.length > 14 ? b.title.slice(0, 13) + '…' : b.title
    return `
      <a class="bookmark-card card" href="${b.url}" target="_blank"
         rel="noopener noreferrer" data-id="${b.id}"
         aria-label="${b.title}" role="listitem" title="${b.title}">
        <img class="bookmark-card__icon"
             src="${b.favicon}"
             alt=""
             aria-hidden="true"
             onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
        />
        <span class="bookmark-card__icon-fallback" aria-hidden="true" style="display:none">
          ${b.title.charAt(0).toUpperCase()}
        </span>
        <span class="bookmark-card__label">${label}</span>
      </a>
    `
  }

  private showContextMenu(id: string, x: number, y: number): void {
    document.querySelector('.bookmark-ctx-menu')?.remove()
    const isPinned = bookmarksModule.isPinned(id)

    const menu = document.createElement('div')
    menu.className = 'bookmark-ctx-menu card'
    menu.style.cssText = `position:fixed;left:${x}px;top:${y}px;z-index:500;min-width:160px;padding:var(--space-2) 0;`
    menu.innerHTML = `
      <button class="bookmark-ctx-item" data-action="pin">
        ${isPinned ? '📌 Unpin' : '📌 Pin'}
      </button>
      <button class="bookmark-ctx-item" data-action="open">
        ↗ Open
      </button>
      <div class="divider" style="margin:var(--space-1) 0"></div>
      <button class="bookmark-ctx-item bookmark-ctx-item--danger" data-action="delete">
        🗑 Delete
      </button>
    `
    document.body.appendChild(menu)

    menu.addEventListener('click', async (e) => {
      const action = (e.target as HTMLElement).dataset.action
      if (action === 'pin') {
        bookmarksModule.togglePin(id)
        this.render()
      } else if (action === 'open') {
        const b = bookmarksModule.getAll().find(b => b.id === id)
        if (b) window.open(b.url, '_blank')
      } else if (action === 'delete') {
        await bookmarksModule.removeBookmark(id)
        this.render()
      }
      menu.remove()
    })

    const dismiss = (e: MouseEvent) => {
      if (!menu.contains(e.target as Node)) { menu.remove(); document.removeEventListener('click', dismiss) }
    }
    setTimeout(() => document.addEventListener('click', dismiss), 50)
  }

  private dedupe(items: BookmarkItem[]): BookmarkItem[] {
    const seen = new Set<string>()
    return items.filter(b => { if (seen.has(b.id)) return false; seen.add(b.id); return true })
  }
}
