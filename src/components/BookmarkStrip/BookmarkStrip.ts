import { ExternalLink, Pin, PinOff, Search, Trash2 } from 'lucide'
import { bookmarksModule } from '@/modules/bookmarks'
import { BookmarkSearch } from '@/components/BookmarkSearch/BookmarkSearch'
import type { BookmarkItem } from '@/modules/bookmarks'
import { icon } from '@/utils/icons'
import { escapeHtml, faviconImg, hydrateFavicons } from '@/utils/domHelpers'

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
        <button class="bookmark-strip__search-btn" type="button"
                aria-label="Search bookmarks" data-tooltip="Search bookmarks  [/]">
          ${icon(Search, 16)}
          <span>Search bookmarks</span>
          <kbd class="bookmark-strip__kbd">/</kbd>
        </button>
      </div>
    `
    hydrateFavicons(this.el)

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
    const label = b.title.length > 18 ? b.title.slice(0, 17) + '…' : b.title
    return `
      <a class="bookmark-card" href="${escapeHtml(b.url)}" target="_blank"
         rel="noopener noreferrer" data-id="${escapeHtml(b.id)}"
         aria-label="${escapeHtml(b.title)}" role="listitem" data-tooltip="${escapeHtml(b.title)}">
        ${b.favicon
          ? `<img class="fav bookmark-card__icon" src="${escapeHtml(b.favicon)}" alt="" aria-hidden="true" draggable="false"
                  data-fav-letter="${escapeHtml(b.title.charAt(0).toUpperCase() || '?')}" />`
          : faviconImg(b.url, b.title, 'bookmark-card__icon', 64)}
        <span class="bookmark-card__label">${escapeHtml(label)}</span>
        ${b.isPinned ? `<span class="bookmark-card__pin" aria-label="Pinned">${icon(Pin, 11, { fill: true })}</span>` : ''}
      </a>
    `
  }

  private showContextMenu(id: string, x: number, y: number): void {
    document.querySelector('.bookmark-ctx-menu')?.remove()
    const isPinned = bookmarksModule.isPinned(id)

    const menu = document.createElement('div')
    menu.className = 'bookmark-ctx-menu card ctx-menu'
    menu.setAttribute('role', 'menu')
    menu.style.cssText = `position:fixed;left:${Math.min(x, window.innerWidth - 200)}px;top:${Math.min(y, window.innerHeight - 160)}px;z-index:500;`
    menu.innerHTML = `
      <button class="bookmark-ctx-item" role="menuitem" data-action="pin">
        ${icon(isPinned ? PinOff : Pin, 16)}<span>${isPinned ? 'Unpin' : 'Pin'}</span>
      </button>
      <button class="bookmark-ctx-item" role="menuitem" data-action="open">
        ${icon(ExternalLink, 16)}<span>Open in new tab</span>
      </button>
      <div class="ctx-menu__sep"></div>
      <button class="bookmark-ctx-item bookmark-ctx-item--danger" role="menuitem" data-action="delete">
        ${icon(Trash2, 16)}<span>Delete</span>
      </button>
    `
    document.body.appendChild(menu)
    menu.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })

    const close = () => {
      menu.remove()
      document.removeEventListener('click', dismiss)
      document.removeEventListener('keydown', onKey)
    }

    menu.addEventListener('click', async (e) => {
      const action = (e.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action
      if (!action) return
      if (action === 'pin') {
        bookmarksModule.togglePin(id)
        this.render()
      } else if (action === 'open') {
        const b = bookmarksModule.getAll().find(b => b.id === id)
        if (b) window.open(b.url, '_blank', 'noopener,noreferrer')
      } else if (action === 'delete') {
        await bookmarksModule.removeBookmark(id)
        this.render()
      }
      close()
    })

    const dismiss = (e: MouseEvent) => { if (!menu.contains(e.target as Node)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    setTimeout(() => document.addEventListener('click', dismiss), 0)
    document.addEventListener('keydown', onKey)
  }

  private dedupe(items: BookmarkItem[]): BookmarkItem[] {
    const seen = new Set<string>()
    return items.filter(b => { if (seen.has(b.id)) return false; seen.add(b.id); return true })
  }
}
